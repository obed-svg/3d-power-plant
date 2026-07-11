"""
Alta masiva de granjas desde la API de monitoreo.

Para cada proyecto minigranja de la API crea una Farm con un layout por
defecto razonable que luego se afina en el editor: SIEMPRE 2 posiciones por
fila, rows = ceil(N/2) con N = cantidad de TCUs, trackers llenados por filas
con las claves TCU en orden natural, e inversores equiespaciados (uno por
fila como máximo).

Las granjas que YA existen (mismo upstream_project_id) se saltan sin tocarlas:
la configuración del usuario es sagrada. Proyectos sin TCUs se reportan y se
omiten — no son un fallo del comando (exit code 0).

Modos adicionales:
- --estimate: para proyectos SIN tcu_status (p. ej. comunicaciones caídas en
  campo), estima la cantidad de trackers desde project_detail.panel_quantity
  con MONITORING_PANELS_PER_TRACKER (≈110, medido contra La Paz Verso 109.9 y
  Paso Norte 109.8) y crea la granja con trackers SIN clave TCU (grises en el
  visor hasta que vuelvan los datos).
- --assign-keys: para granjas existentes cuyos trackers están TODOS sin clave
  (creadas con --estimate), si tcu_status ya responde y la cantidad coincide,
  asigna las claves en orden natural. Solo rellena vacíos; jamás sobreescribe.

Uso: ./manage.py sync_farms [--estimate] [--assign-keys]
"""

import math

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db.models import Max
from django.utils.text import slugify

from farms.layout import LayoutValidationError, sync_layout
from farms.models import Farm, Tracker
from upstream.client import get_client
from upstream.exceptions import UpstreamError


def default_layout_payload(tcu_keys: list[str], inverters: list[dict]) -> dict:
    """Payload de layout por defecto para sync_layout.

    Grilla de 2 posiciones por fila llenada por filas (fila 1: pos 1 y 2,
    fila 2: ...); si N es impar la última fila queda con un solo tracker.
    Los M inversores se reparten equiespaciados entre las R filas:
    fila_i = round((i + 0.5) * R / M), clampeada a [1, R] y desplazada +1
    si colisiona (a lo sumo un inversor por fila).
    """
    rows = math.ceil(len(tcu_keys) / 2)
    trackers = [
        {"row": idx // 2 + 1, "col": idx % 2 + 1, "tcu_key": key, "panel_type": ""}
        for idx, key in enumerate(tcu_keys)
    ]

    inverter_items: list[dict] = []
    used_rows: set[int] = set()
    total = len(inverters)
    for i, item in enumerate(inverters):
        row = round((i + 0.5) * rows / total)
        row = max(1, min(rows, row))
        while row in used_rows and row < rows:
            row += 1
        if row in used_rows:
            continue  # más inversores que filas: los sobrantes quedan sin fila
        used_rows.add(row)
        inverter_items.append(
            {"row": row, "upstream_inverter_id": item["id"], "name": item.get("dev_name", "")}
        )

    return {
        "grid": {"rows": rows, "cols": 2},
        "default_panel_type": "2P",
        "trackers": trackers,
        "inverters": inverter_items,
    }


def unique_slug(name: str, project_id: int) -> str:
    """Slug a partir del nombre; si colisiona, se sufija con el project_id."""
    base = slugify(name) or f"granja-{project_id}"
    if Farm.objects.filter(slug=base).exists():
        return f"{base}-{project_id}"
    return base


class Command(BaseCommand):
    help = (
        "Crea granjas nuevas desde la API de monitoreo con un layout por defecto. "
        "Las granjas existentes NO se modifican."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--estimate",
            action="store_true",
            help=(
                "Crear también granjas para proyectos sin tcu_status, estimando "
                "los trackers desde panel_quantity (quedan sin clave TCU)."
            ),
        )
        parser.add_argument(
            "--assign-keys",
            action="store_true",
            help=(
                "Asignar claves TCU (orden natural) a granjas existentes cuyos "
                "trackers están todos sin clave, si tcu_status ya responde."
            ),
        )

    def handle(self, *args, **options):
        client = get_client()
        mode = "MOCK" if client.is_mock else "REAL"
        self.stdout.write(f"Cliente: {mode}\n")

        try:
            projects = client.list_projects()
        except UpstreamError as exc:
            self.stdout.write(self.style.ERROR(f"No se pudo listar proyectos: {exc.detail}"))
            return

        next_order = (Farm.objects.aggregate(top=Max("display_order"))["top"] or 0) + 1
        created = existing = skipped = 0

        for project in projects:
            project_id = project["id"]
            name = project.get("name") or f"Proyecto {project_id}"
            label = f"'{name}' (proyecto {project_id})"

            # Las granjas ya configuradas son sagradas. Única excepción
            # explícita: --assign-keys rellena claves TCU cuando TODAS están
            # vacías (granjas creadas con --estimate) y los datos ya llegan.
            farm = Farm.objects.filter(upstream_project_id=project_id).first()
            if farm is not None:
                existing += 1
                if (
                    options["assign_keys"]
                    and farm.trackers.exists()
                    and not farm.trackers.exclude(tcu_key="").exists()
                ):
                    self._assign_keys(client, farm, label)
                else:
                    self.stdout.write(f"  • {label}: ya existe — no se toca.")
                continue

            tcu_keys: list[str] | None = None
            estimated = False
            try:
                status = client.tcu_status(project_id)
            except UpstreamError as exc:
                if options["estimate"]:
                    tcu_keys = self._estimate_keys(client, project_id, label)
                    estimated = tcu_keys is not None
                if tcu_keys is None:
                    skipped += 1
                    self.stdout.write(
                        self.style.WARNING(f"  ✗ {label}: sin datos de TCUs ({exc.detail}) — omitida.")
                    )
                    continue
            else:
                tcus = status.get("tcus") or {}
                if not tcus:
                    skipped += 1
                    self.stdout.write(self.style.WARNING(f"  ✗ {label}: sin TCUs reportadas — omitida."))
                    continue
                # Claves string en orden natural ("2" antes que "10").
                tcu_keys = sorted(tcus, key=lambda k: (len(k), k))

            try:
                inverters = client.inverters(project_id)
            except UpstreamError:
                inverters = []  # granja sin inversores; no es un error

            farm = Farm.objects.create(
                name=name,
                slug=unique_slug(name, project_id),
                upstream_project_id=project_id,
                upstream_project_name=name,
                display_order=next_order,
            )
            try:
                layout = sync_layout(farm, default_layout_payload(tcu_keys, inverters))
            except LayoutValidationError as exc:
                # Datos upstream fuera de lo esperado (p. ej. grilla > 50 filas).
                farm.delete()
                skipped += 1
                self.stdout.write(
                    self.style.WARNING(f"  ✗ {label}: layout por defecto inválido ({exc}) — omitida.")
                )
                continue

            created += 1
            next_order += 1
            suffix = " [ESTIMADA: trackers sin clave TCU]" if estimated else ""
            self.stdout.write(
                self.style.SUCCESS(
                    f"  ✓ {label}: creada como '{farm.slug}' — "
                    f"{len(layout['trackers'])} trackers, {len(layout['inverters'])} inversores "
                    f"(grilla {layout['grid']['rows']}×{layout['grid']['cols']}).{suffix}"
                )
            )

        self.stdout.write(
            f"\nResumen: {created} creada(s), {existing} ya existía(n), {skipped} sin datos."
        )

    def _estimate_keys(self, client, project_id, label) -> list[str] | None:
        """Trackers estimados desde project_detail.panel_quantity, como claves
        vacías (la identidad de cada TCU se desconoce hasta que haya datos).
        Ratio medido contra granjas reales: ~110 páneles/tracker (La Paz
        Verso 109.9, Paso Norte 109.8) — configurable por env."""
        try:
            detail = client.project_detail(project_id)
        except UpstreamError as exc:
            self.stdout.write(
                self.style.WARNING(f"  ✗ {label}: sin project_detail para estimar ({exc.detail}).")
            )
            return None
        # La API real devuelve panel_quantity a veces como string ("2196").
        try:
            panel_quantity = float(detail.get("panel_quantity") or 0)
        except (TypeError, ValueError):
            panel_quantity = 0
        if panel_quantity <= 0:
            return None
        estimated = max(1, round(panel_quantity / settings.MONITORING_PANELS_PER_TRACKER))
        self.stdout.write(
            f"    → estimación: {panel_quantity} páneles / "
            f"{settings.MONITORING_PANELS_PER_TRACKER:g} ≈ {estimated} trackers."
        )
        return [""] * estimated

    def _assign_keys(self, client, farm, label):
        """Rellena claves TCU vacías si tcu_status ya responde y coincide."""
        try:
            status = client.tcu_status(farm.upstream_project_id)
        except UpstreamError as exc:
            self.stdout.write(f"  • {label}: existe sin claves; TCUs aún sin datos ({exc.detail}).")
            return
        keys = sorted(status.get("tcus") or {}, key=lambda k: (len(k), k))
        trackers = list(farm.trackers.order_by("row", "col"))
        if not keys:
            self.stdout.write(f"  • {label}: existe sin claves; la API no reporta TCUs aún.")
            return
        if len(keys) != len(trackers):
            self.stdout.write(
                self.style.WARNING(
                    f"  ✗ {label}: la API reporta {len(keys)} TCUs pero la granja tiene "
                    f"{len(trackers)} trackers — ajusta el layout en el editor y reintenta."
                )
            )
            return
        for tracker, key in zip(trackers, keys):
            tracker.tcu_key = key
        Tracker.objects.bulk_update(trackers, ["tcu_key"])
        self.stdout.write(self.style.SUCCESS(f"  ✓ {label}: {len(keys)} claves TCU asignadas."))
