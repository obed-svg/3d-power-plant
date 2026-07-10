"""
Prueba cada endpoint del cliente de monitoreo y reporta estado por endpoint.

Uso:
  ./manage.py check_upstream --project-id 1

El día que lleguen las credenciales reales, este comando valida de un tiro:
auth (header/formato), el prefijo /monitoring y los formatos de fecha.
En modo mock (MONITORING_MOCK=1) debe salir todo OK.
"""

from django.core.management.base import BaseCommand

from upstream.client import get_client
from upstream.datetimes import last_minutes_window, today_window
from upstream.exceptions import UpstreamError


class Command(BaseCommand):
    help = "Prueba todos los endpoints de la API de monitoreo y reporta su estado."

    def add_arguments(self, parser):
        parser.add_argument(
            "--project-id",
            type=int,
            default=1,
            help="ID del proyecto upstream a consultar (default: 1).",
        )

    def handle(self, *args, **options):
        project_id = options["project_id"]
        client = get_client()
        mode = "MOCK" if client.is_mock else "REAL"
        self.stdout.write(f"Cliente: {mode} · proyecto upstream: {project_id}\n")

        window_hour = last_minutes_window(60)
        window_today = today_window()
        checks = [
            ("projects (/project/?minifarms=1&menu=1)", lambda: client.list_projects()),
            ("project_detail", lambda: client.project_detail(project_id)),
            ("tcus (tcu_status)", lambda: client.tcu_status(project_id)),
            ("inverters", lambda: client.inverters(project_id)),
            ("weather (últimos 60 min)", lambda: client.weather(project_id, *window_hour)),
            ("relay", lambda: client.relay(project_id)),
            ("meter (quoia hoy)", lambda: client.quoia_history(project_id, *window_today)),
            ("shelter (últimos 60 min)", lambda: client.shelter(project_id, *window_hour)),
        ]

        failures = 0
        for label, call in checks:
            try:
                result = call()
            except UpstreamError as exc:
                failures += 1
                self.stdout.write(self.style.ERROR(f"  ✗ {label}: {exc.detail}"))
            else:
                size = len(result) if hasattr(result, "__len__") else "?"
                self.stdout.write(self.style.SUCCESS(f"  ✓ {label} (items: {size})"))

        if failures:
            self.stdout.write(self.style.ERROR(f"\n{failures} endpoint(s) con fallo."))
            raise SystemExit(1)
        self.stdout.write(self.style.SUCCESS("\nTodos los endpoints OK."))
