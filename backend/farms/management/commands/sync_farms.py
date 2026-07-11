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

Uso: ./manage.py sync_farms   (ideal con MONITORING_MOCK=1 para probar)
"""

import math

from django.core.management.base import BaseCommand
from django.db.models import Max
from django.utils.text import slugify

from farms.layout import LayoutValidationError, sync_layout
from farms.models import Farm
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

            # Las granjas ya configuradas son sagradas: ni se consultan.
            if Farm.objects.filter(upstream_project_id=project_id).exists():
                existing += 1
                self.stdout.write(f"  • {label}: ya existe — no se toca.")
                continue

            try:
                status = client.tcu_status(project_id)
            except UpstreamError as exc:
                skipped += 1
                self.stdout.write(self.style.WARNING(f"  ✗ {label}: sin datos de TCUs ({exc.detail}) — omitida."))
                continue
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
            self.stdout.write(
                self.style.SUCCESS(
                    f"  ✓ {label}: creada como '{farm.slug}' — "
                    f"{len(layout['trackers'])} trackers, {len(layout['inverters'])} inversores "
                    f"(grilla {layout['grid']['rows']}×{layout['grid']['cols']})."
                )
            )

        self.stdout.write(
            f"\nResumen: {created} creada(s), {existing} ya existía(n), {skipped} sin datos."
        )
