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

from concurrent.futures import ThreadPoolExecutor

from django.conf import settings
from django.core.cache import cache

from upstream.client import get_client
from upstream.datetimes import fmt_data_ts, last_minutes_window, now_bogota, today_window
from upstream.exceptions import UpstreamError

SECTIONS = ("tcus", "inverters", "weather", "relay", "meter", "shelter")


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


def _fetch_tcus(client, project_id):
    data = client.tcu_status(project_id)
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
    out = {}
    for variable in ("irradiation", "temperature", "wind_speed"):
        latest = _latest_point(data.get(variable) or {})
        if latest:
            latest["unit"] = units.get(variable, "")
        out[variable] = latest
    return out


def _fetch_relay(client, project_id):
    return client.relay(project_id)


def _fetch_meter(client, project_id):
    init_date, end_date = today_window()
    data = client.quoia_history(project_id, init_date, end_date) or {}
    if not data:
        return {"today_kwh": None, "unit": "kWh", "first": None, "last": None}
    items = sorted(data.items(), key=lambda kv: kv[0])
    first_ts, first = items[0]
    last_ts, last = items[-1]
    try:
        # SUPUESTO: registro acumulado → energía de hoy = último − primero.
        # Los crudos first/last van expuestos para ajustar la fórmula si la
        # semántica real difiere, sin tocar la API ni el front.
        today_kwh = round(float(last["value"]) - float(first["value"]), 2)
    except (KeyError, TypeError, ValueError):
        today_kwh = None
    return {
        "today_kwh": today_kwh,
        "unit": (last or {}).get("unit", "kWh"),
        "first": {"time": first_ts, "value": (first or {}).get("value")},
        "last": {"time": last_ts, "value": (last or {}).get("value")},
    }


def _fetch_shelter(client, project_id):
    date_from, date_to = last_minutes_window(60)
    data = client.shelter(project_id, date_from, date_to) or {}
    out = {}
    for name, series in data.items():
        if not isinstance(series, dict):
            continue
        latest = _latest_point(series)
        if latest:
            latest["unit"] = series.get("unit", "")
        out[name] = latest
    return out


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


def get_section(client, project_id, section, use_cache=True):
    """Envelope de una sección, resolviendo cache fresh/last-good."""
    if use_cache:
        fresh = cache.get(_fresh_key(project_id, section))
        if fresh is not None:
            return fresh

    try:
        data = FETCHERS[section](client, project_id)
    except UpstreamError as exc:
        last_good = cache.get(_last_good_key(project_id, section)) if use_cache else None
        if last_good is not None:
            envelope = _envelope(True, True, last_good["fetched_at"], last_good["data"], exc.detail)
        else:
            envelope = _envelope(False, False, None, None, exc.detail)
        if use_cache:
            # Cachear el fallo también: no martillar un upstream caído.
            cache.set(_fresh_key(project_id, section), envelope, settings.BFF_CACHE_TTL)
        return envelope
    except Exception as exc:  # noqa: BLE001 — una sección jamás produce un 500
        return _envelope(False, False, None, None, f"error interno: {exc.__class__.__name__}: {exc}")

    fetched_at = fmt_data_ts(now_bogota())
    envelope = _envelope(True, False, fetched_at, data, None)
    if use_cache:
        cache.set(_fresh_key(project_id, section), envelope, settings.BFF_CACHE_TTL)
        cache.set(
            _last_good_key(project_id, section),
            {"data": data, "fetched_at": fetched_at},
            settings.BFF_LAST_GOOD_TTL,
        )
    return envelope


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

    with ThreadPoolExecutor(max_workers=len(SECTIONS)) as pool:
        futures = {
            section: pool.submit(get_section, client, project_id, section, use_cache)
            for section in SECTIONS
        }
        sections = {section: future.result() for section, future in futures.items()}

    return {"generated_at": fmt_data_ts(now_bogota()), "sections": sections}
