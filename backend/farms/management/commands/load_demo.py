"""
Crea/actualiza la granja demo "La Vaquería" para desarrollo y QA.

Refleja el plano real (docs/LaVaquería-ELE-PL): 13 filas × 2 posiciones;
filas 1–6 con un solo tracker, filas 7–13 dobles → 20 trackers. Las claves
TCU van deliberadamente FUERA de orden (como en campo) e incluyen las TCUs
"7"/"16" (offline en el mock) y la "3" (atascada) para probar los estados
visuales. 5 inversores en las filas 2/5/8/11/13 enlazados a los ids del mock.

Idempotente por construcción: reusa sync_layout (replace canónico).
Uso: ./manage.py load_demo   (ideal con MONITORING_MOCK=1)
"""

from django.core.management.base import BaseCommand

from farms.layout import sync_layout
from farms.models import Farm

DEMO_SLUG = "la-vaqueria"

# (fila, posición) → clave TCU. Fuera de orden a propósito.
TCU_BY_CELL = {
    # Filas 1–6: solo posición 1.
    (1, 1): "13",
    (2, 1): "7",   # offline en el mock
    (3, 1): "20",
    (4, 1): "1",
    (5, 1): "16",  # offline en el mock
    (6, 1): "9",
    # Filas 7–13: posiciones 1 y 2.
    (7, 1): "2",
    (7, 2): "10",
    (8, 1): "15",
    (8, 2): "5",
    (9, 1): "4",
    (9, 2): "19",
    (10, 1): "18",
    (10, 2): "8",
    (11, 1): "6",
    (11, 2): "14",
    (12, 1): "11",
    (12, 2): "17",
    (13, 1): "3",  # atascada a -90° en el mock
    (13, 2): "12",
}

# Dos trackers en 1P (el resto hereda el default 2P).
ONE_P_CELLS = {(4, 1), (9, 2)}

# fila → (id del inversor en la API mock, nombre)
INVERTERS = {
    2: (10, "Inversor 1"),
    5: (11, "Inversor 2"),
    8: (12, "Inversor 3"),
    11: (13, "Inversor 4"),
    13: (14, "Inversor 5"),
}


def demo_payload() -> dict:
    return {
        "grid": {"rows": 13, "cols": 2},
        "default_panel_type": "2P",
        "trackers": [
            {
                "row": row,
                "col": col,
                "tcu_key": key,
                "panel_type": "1P" if (row, col) in ONE_P_CELLS else "",
            }
            for (row, col), key in sorted(TCU_BY_CELL.items())
        ],
        "inverters": [
            {"row": row, "upstream_inverter_id": upstream_id, "name": name}
            for row, (upstream_id, name) in sorted(INVERTERS.items())
        ],
    }


class Command(BaseCommand):
    help = "Crea/actualiza la granja demo 'La Vaquería' (20 trackers, 5 inversores)."

    def handle(self, *args, **options):
        farm, created = Farm.objects.get_or_create(
            slug=DEMO_SLUG,
            defaults={
                "name": "La Vaquería",
                "upstream_project_id": 1,
                "upstream_project_name": "Minigranja La Vaquería",
                "rows": 13,
                "cols": 2,
                "default_panel_type": "2P",
            },
        )
        layout = sync_layout(farm, demo_payload())
        action = "creada" if created else "actualizada"
        self.stdout.write(
            self.style.SUCCESS(
                f"Granja '{farm.name}' {action}: "
                f"{len(layout['trackers'])} trackers, {len(layout['inverters'])} inversores "
                f"(grilla {layout['grid']['rows']}×{layout['grid']['cols']})."
            )
        )
