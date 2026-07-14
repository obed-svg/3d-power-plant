"""
Serialización canónica y sincronización del layout de una granja.

El editor del admin (B6) manda el layout completo como JSON; aquí se valida
todo y se deja la DB exactamente como el payload (replace canónico). El
servidor SIEMPRE responde el estado canónico resultante: el JS del editor es
tonto y re-renderiza lo que reciba.
"""

from django.conf import settings
from django.db import transaction

from upstream.client import get_client
from upstream.exceptions import UpstreamError

from .models import Farm, Inverter, Tracker

MAX_GRID = 50
VALID_PANEL_TYPES = {"", "1P", "2P"}


class LayoutValidationError(Exception):
    """Payload de layout inválido; `errors` lista mensajes para el editor."""

    def __init__(self, errors):
        self.errors = list(errors)
        super().__init__("; ".join(self.errors))


def serialize_layout(farm: Farm) -> dict:
    """Estado canónico del layout, tal como lo consumen el editor y el visor."""
    return {
        "farm_id": farm.pk,
        "slug": farm.slug,
        "name": farm.name,
        "upstream_project_id": farm.upstream_project_id,
        "grid": {"rows": farm.rows, "cols": farm.cols},
        "default_panel_type": farm.default_panel_type,
        "trackers": [
            {
                "row": t.row,
                "col": t.col,
                "tcu_key": t.tcu_key,
                "panel_type": t.panel_type or None,  # None = hereda el default
            }
            for t in farm.trackers.order_by("row", "col")
        ],
        "inverters": [
            {"row": i.row, "upstream_inverter_id": i.upstream_inverter_id, "name": i.name}
            for i in farm.inverters.order_by("row")
        ],
    }


def upstream_layout_options(project_id: int) -> dict:
    """Opciones vivas del upstream (claves TCU e inversores) para el editor.

    Si el upstream falla, cada bloque degrada a available:false y el editor
    cae a inputs de texto libre — esta función jamás lanza UpstreamError.
    La comparten el admin (layout_data_view) y el BFF (farm_layout_options).
    """
    client = get_client()

    try:
        # Timeout largo (el de background): con TCUs offline en campo la API
        # tarda >20 s (medido: 21 s en La Paz Verso) y con el timeout normal
        # el editor caía SIEMPRE a entrada manual en esas granjas.
        status = client.tcu_status(
            project_id, read_timeout=settings.MONITORING_TIMEOUT_READ_BG
        )
        keys = [
            {"key": key, "status": value.get("status", "")}
            for key, value in sorted(
                status.get("tcus", {}).items(), key=lambda kv: (len(kv[0]), kv[0])
            )
        ]
        tcu_options = {"available": True, "keys": keys, "error": None}
    except UpstreamError as exc:
        tcu_options = {"available": False, "keys": [], "error": exc.detail}

    try:
        items = client.inverters(project_id)
        inverter_options = {
            "available": True,
            "items": [
                {"id": item["id"], "dev_name": item.get("dev_name", "")} for item in items
            ],
            "error": None,
        }
    except UpstreamError as exc:
        inverter_options = {"available": False, "items": [], "error": exc.detail}

    return {"tcu_options": tcu_options, "inverter_options": inverter_options}


def _as_int(value, label, errors, minimum=1, maximum=None):
    try:
        number = int(value)
    except (TypeError, ValueError):
        errors.append(f"{label}: entero inválido ({value!r})")
        return None
    if number < minimum or (maximum is not None and number > maximum):
        errors.append(f"{label}: fuera de rango ({number})")
        return None
    return number


def validate_payload(payload) -> dict:
    """Valida y normaliza el payload del editor. Lanza LayoutValidationError."""
    if not isinstance(payload, dict):
        raise LayoutValidationError(["El payload debe ser un objeto JSON."])

    errors: list[str] = []

    grid = payload.get("grid") or {}
    rows = _as_int(grid.get("rows"), "grid.rows", errors, 1, MAX_GRID)
    cols = _as_int(grid.get("cols"), "grid.cols", errors, 1, MAX_GRID)

    default_panel = payload.get("default_panel_type", "2P")
    if default_panel not in {"1P", "2P"}:
        errors.append(f"default_panel_type inválido: {default_panel!r}")

    trackers_raw = payload.get("trackers", [])
    if not isinstance(trackers_raw, list):
        errors.append("trackers debe ser una lista.")
        trackers_raw = []
    inverters_raw = payload.get("inverters", [])
    if not isinstance(inverters_raw, list):
        errors.append("inverters debe ser una lista.")
        inverters_raw = []

    trackers: list[dict] = []
    seen_cells: set[tuple[int, int]] = set()
    seen_tcus: dict[str, str] = {}
    for idx, item in enumerate(trackers_raw):
        label = f"trackers[{idx}]"
        if not isinstance(item, dict):
            errors.append(f"{label}: debe ser un objeto.")
            continue
        row = _as_int(item.get("row"), f"{label}.row", errors, 1, rows or MAX_GRID)
        col = _as_int(item.get("col"), f"{label}.col", errors, 1, cols or MAX_GRID)
        if row is None or col is None:
            continue
        cell = (row, col)
        if cell in seen_cells:
            errors.append(f"Celda duplicada en el payload: F{row}·P{col}.")
            continue
        seen_cells.add(cell)

        tcu_key = str(item.get("tcu_key") or "").strip()
        if len(tcu_key) > 16:
            errors.append(f"F{row}·P{col}: clave TCU demasiado larga.")
            continue
        if tcu_key:
            if tcu_key in seen_tcus:
                errors.append(
                    f"Clave TCU '{tcu_key}' duplicada: F{row}·P{col} y {seen_tcus[tcu_key]}."
                )
            else:
                seen_tcus[tcu_key] = f"F{row}·P{col}"

        panel = item.get("panel_type") or ""
        if panel not in VALID_PANEL_TYPES:
            errors.append(f"F{row}·P{col}: panel_type inválido ({panel!r}).")
            continue

        trackers.append({"row": row, "col": col, "tcu_key": tcu_key, "panel_type": panel})

    inverters: list[dict] = []
    seen_rows: set[int] = set()
    seen_upstream: set[int] = set()
    for idx, item in enumerate(inverters_raw):
        label = f"inverters[{idx}]"
        if not isinstance(item, dict):
            errors.append(f"{label}: debe ser un objeto.")
            continue
        row = _as_int(item.get("row"), f"{label}.row", errors, 1, rows or MAX_GRID)
        if row is None:
            continue
        if row in seen_rows:
            errors.append(f"Más de un inversor en la fila {row}.")
            continue
        seen_rows.add(row)

        upstream_id = item.get("upstream_inverter_id")
        if upstream_id is not None:
            try:
                upstream_id = int(upstream_id)
            except (TypeError, ValueError):
                errors.append(f"{label}.upstream_inverter_id: entero inválido.")
                continue
            if upstream_id in seen_upstream:
                errors.append(f"Inversor de la API {upstream_id} asignado a más de una fila.")
                continue
            seen_upstream.add(upstream_id)

        name = str(item.get("name") or "").strip()[:120]
        inverters.append({"row": row, "upstream_inverter_id": upstream_id, "name": name})

    if errors:
        raise LayoutValidationError(errors)

    return {
        "rows": rows,
        "cols": cols,
        "default_panel_type": default_panel,
        "trackers": trackers,
        "inverters": inverters,
    }


@transaction.atomic
def sync_layout(farm: Farm, payload) -> dict:
    """Valida y deja la DB exactamente como el payload; devuelve el canónico.

    Trackers e inversores son hojas (nada los referencia), así que el sync es
    un replace completo dentro de la transacción. Esto evita los bugs clásicos
    del diff: swap de claves TCU contra el unique, celdas movidas, huérfanos
    al encoger la grilla, etc. Si la validación falla no se toca nada.
    """
    data = validate_payload(payload)

    farm.rows = data["rows"]
    farm.cols = data["cols"]
    farm.default_panel_type = data["default_panel_type"]
    farm.save(update_fields=["rows", "cols", "default_panel_type", "updated_at"])

    farm.trackers.all().delete()
    farm.inverters.all().delete()
    Tracker.objects.bulk_create(Tracker(farm=farm, **t) for t in data["trackers"])
    Inverter.objects.bulk_create(Inverter(farm=farm, **i) for i in data["inverters"])

    return serialize_layout(farm)
