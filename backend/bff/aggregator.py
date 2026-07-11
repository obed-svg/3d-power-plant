"""
Agregación de datos vivos para el visor.

Seis secciones (tcus, inverters, weather, relay, meter, shelter), cada una con
su fetcher + normalizador. Se consultan EN PARALELO y cada una captura su
propia falla: una sección caída jamás tumba el resto ni produce un 500.

Envelope por sección:
  {available, stale, fetched_at, data, error}

Cache en RAM (LocMem), dos niveles por (project_id, sección):
  - fresh (BFF_CACHE_TTL, ~20 s): evita martillar el upstream con varias
    pestañas/usuarios; también cachea fallos brevemente.
  - last-good (BFF_LAST_GOOD_TTL, ~1 h): último dato bueno → si el upstream
    falla, se responde ese dato con stale=true ("obsoleto") en vez de nada.

NADA de esto toca la base de datos (ver docs/plan.md § Persistencia).
"""

import logging
import threading
from concurrent.futures import ThreadPoolExecutor

from django.conf import settings
from django.core.cache import cache

from upstream.client import get_client
from upstream.datetimes import fmt_data_ts, last_minutes_window, now_bogota, today_window
from upstream.exceptions import UpstreamError

logger = logging.getLogger(__name__)

SECTIONS = ("tcus", "inverters", "weather", "relay", "meter", "shelter")

# Mensaje genérico para bugs internos: el detalle real va al log del servidor,
# nunca al cliente (evita filtrar clases/mensajes de excepción al browser).
INTERNAL_ERROR_MESSAGE = "error interno inesperado"


# --- fetchers + normalizadores ------------------------------------------------


def _latest_point(series):
    """De una serie {ts: valor} devuelve {time, value} del punto más reciente.

    Los timestamps de la API son 'YYYY-MM-DD HH:MM:SS' → el orden
    lexicográfico coincide con el cronológico.
    """
    points = [(ts, value) for ts, value in series.items() if ts != "unit"]
    if not points:
        return None
    ts, value = max(points, key=lambda kv: kv[0])
    return {"time": ts, "value": value}


def _latest_with_unit(series, unit):
    """Último punto de la serie con su unidad — semántica única para todas
    las secciones que reducen series a "valor actual" (clima, shelter)."""
    latest = _latest_point(series or {})
    if latest:
        latest["unit"] = unit
    return latest


def _fetch_tcus(client, project_id, read_timeout=None):
    data = client.tcu_status(project_id, read_timeout=read_timeout)
    return {
        "online": data.get("tcu_online_count", 0),
        "offline": data.get("tcu_offline_count", 0),
        "items": data.get("tcus", {}),
    }


def _fetch_inverters(client, project_id):
    return client.inverters(project_id)


def _fetch_weather(client, project_id):
    date_from, date_to = last_minutes_window(60)
    data = client.weather(project_id, date_from, date_to) or {}
    units = data.get("unit", {})
    return {
        variable: _latest_with_unit(data.get(variable), units.get(variable, ""))
        for variable in ("irradiation", "temperature", "wind_speed")
    }


def _fetch_relay(client, project_id):
    return client.relay(project_id)


def _meter_point(raw):
    """Normaliza un punto del histórico del medidor: la API documenta dicts
    {value, unit}, pero se tolera un número plano (defensivo)."""
    if isinstance(raw, dict):
        return raw.get("value"), raw.get("unit")
    return raw, None


def _fetch_meter(client, project_id):
    init_date, end_date = today_window()
    data = client.quoia_history(project_id, init_date, end_date) or {}
    if not data:
        return {"today_kwh": None, "unit": "kWh", "first": None, "last": None}
    items = sorted(data.items(), key=lambda kv: kv[0])
    first_ts, first_raw = items[0]
    last_ts, last_raw = items[-1]
    first_value, first_unit = _meter_point(first_raw)
    last_value, last_unit = _meter_point(last_raw)
    try:
        # SUPUESTO: registro acumulado → energía de hoy = último − primero.
        # Los crudos first/last van expuestos para ajustar la fórmula si la
        # semántica real difiere, sin tocar la API ni el front.
        today_kwh = round(float(last_value) - float(first_value), 2)
    except (TypeError, ValueError):
        today_kwh = None
    return {
        "today_kwh": today_kwh,
        "unit": last_unit or first_unit or "kWh",
        "first": {"time": first_ts, "value": first_value},
        "last": {"time": last_ts, "value": last_value},
    }


def _fetch_shelter(client, project_id):
    date_from, date_to = last_minutes_window(60)
    data = client.shelter(project_id, date_from, date_to) or {}
    return {
        name: _latest_with_unit(series, series.get("unit", ""))
        for name, series in data.items()
        if isinstance(series, dict)
    }


FETCHERS = {
    "tcus": _fetch_tcus,
    "inverters": _fetch_inverters,
    "weather": _fetch_weather,
    "relay": _fetch_relay,
    "meter": _fetch_meter,
    "shelter": _fetch_shelter,
}


# --- cache + envelope ----------------------------------------------------------


def _fresh_key(project_id, section):
    return f"bff:fresh:{project_id}:{section}"


def _last_good_key(project_id, section):
    return f"bff:lastgood:{project_id}:{section}"


def _envelope(available, stale, fetched_at, data, error):
    return {
        "available": available,
        "stale": stale,
        "fetched_at": fetched_at,
        "data": data,
        "error": error,
    }


# --- refresco en segundo plano (stale-while-revalidate) ------------------------
# tcu_status puede tardar >20 s cuando la API espera TCUs offline en campo
# (medido: 21 s en La Paz Verso con 7 offline). El request del visor NUNCA
# espera eso: responde ya con el último dato bueno (stale) o con "caído", y
# un hilo refresca la sección con timeout generoso; el siguiente poll la ve.

_BG_REFRESHING: set[tuple[int, str]] = set()
_BG_LOCK = threading.Lock()
# En tests se pone en True para que el refresco corra inline (determinista).
SYNC_REFRESH_FOR_TESTS = False


def _run_fetcher(client, project_id, section, background=False):
    if section == "tcus":
        read_timeout = settings.MONITORING_TIMEOUT_READ_BG if background else None
        return _fetch_tcus(client, project_id, read_timeout=read_timeout)
    return FETCHERS[section](client, project_id)


def _store_success(project_id, section, data):
    fetched_at = fmt_data_ts(now_bogota())
    envelope = _envelope(True, False, fetched_at, data, None)
    cache.set(_fresh_key(project_id, section), envelope, settings.BFF_CACHE_TTL)
    cache.set(
        _last_good_key(project_id, section),
        {"data": data, "fetched_at": fetched_at},
        settings.BFF_LAST_GOOD_TTL,
    )
    return envelope


def _background_refresh(client, project_id, section):
    key = (project_id, section)
    with _BG_LOCK:
        if key in _BG_REFRESHING:
            return
        _BG_REFRESHING.add(key)

    def job():
        try:
            try:
                data = _run_fetcher(client, project_id, section, background=True)
            except UpstreamError as exc:
                logger.warning(
                    "Refresco en segundo plano falló (%s, proyecto %s): %s",
                    section,
                    project_id,
                    exc.detail,
                )
                last_good = cache.get(_last_good_key(project_id, section))
                if last_good is not None:
                    envelope = _envelope(
                        True, True, last_good["fetched_at"], last_good["data"], exc.detail
                    )
                else:
                    envelope = _envelope(False, False, None, None, exc.detail)
                cache.set(_fresh_key(project_id, section), envelope, settings.BFF_CACHE_TTL)
            except Exception:  # noqa: BLE001
                logger.exception(
                    "Error interno en refresco de %s (proyecto %s)", section, project_id
                )
            else:
                _store_success(project_id, section, data)
        finally:
            with _BG_LOCK:
                _BG_REFRESHING.discard(key)

    if SYNC_REFRESH_FOR_TESTS:
        job()
    else:
        threading.Thread(
            target=job, daemon=True, name=f"bff-refresh-{project_id}-{section}"
        ).start()


def get_section(client, project_id, section, use_cache=True):
    """Envelope de una sección: fresh → stale-while-revalidate → fetch síncrono."""
    if use_cache:
        fresh = cache.get(_fresh_key(project_id, section))
        if fresh is not None:
            return fresh

        last_good = cache.get(_last_good_key(project_id, section))
        if last_good is not None:
            # Responde YA con el dato viejo y refresca en background — la
            # sección lenta jamás bloquea el request del visor.
            envelope = _envelope(
                True, True, last_good["fetched_at"], last_good["data"],
                "actualizando en segundo plano",
            )
            cache.set(_fresh_key(project_id, section), envelope, settings.BFF_CACHE_TTL)
            _background_refresh(client, project_id, section)
            return envelope

    # Primera vez (sin last-good): fetch síncrono con el timeout normal.
    try:
        data = _run_fetcher(client, project_id, section, background=False)
    except UpstreamError as exc:
        logger.warning(
            "Upstream caído en sección %s (proyecto %s): %s", section, project_id, exc.detail
        )
        envelope = _envelope(False, False, None, None, exc.detail)
        if use_cache:
            # Cachea el fallo (no martillar) y reintenta con timeout largo en
            # background: si solo era lentitud, el siguiente poll ya la ve.
            cache.set(_fresh_key(project_id, section), envelope, settings.BFF_CACHE_TTL)
            _background_refresh(client, project_id, section)
        return envelope
    except Exception:  # noqa: BLE001 — una sección jamás produce un 500
        # Detalle completo al log del servidor; al cliente solo un genérico.
        logger.exception(
            "Error interno agregando la sección %s (proyecto %s)", section, project_id
        )
        return _envelope(False, False, None, None, INTERNAL_ERROR_MESSAGE)

    if not use_cache:
        fetched_at = fmt_data_ts(now_bogota())
        return _envelope(True, False, fetched_at, data, None)
    return _store_success(project_id, section, data)


def live_snapshot(project_id, mock_fail=None):
    """Snapshot completo: fan-out paralelo de las 6 secciones.

    `mock_fail` (solo DEBUG + cliente mock, vía ?mock_fail=a,b) fuerza
    secciones caídas para probar la UX; en ese caso se salta el cache para
    no contaminarlo.
    """
    client = get_client()
    use_cache = True
    if mock_fail is not None and getattr(client, "is_mock", False):
        client.fail_sections = set(mock_fail)
        use_cache = False

    # Executor POR LLAMADA a propósito: aísla las granjas entre sí (un
    # upstream lento en una granja no agota los workers de las demás) y el
    # costo de spawn (~µs por hilo, ≤3 veces/min por granja gracias al cache
    # fresh) es despreciable. No "optimizar" a un pool global sin resolver
    # esa contención.
    with ThreadPoolExecutor(max_workers=len(SECTIONS)) as pool:
        futures = {
            section: pool.submit(get_section, client, project_id, section, use_cache)
            for section in SECTIONS
        }
        sections = {section: future.result() for section, future in futures.items()}

    return {"generated_at": fmt_data_ts(now_bogota()), "sections": sections}
