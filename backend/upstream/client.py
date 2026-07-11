"""
Cliente HTTP de la API de monitoreo.

ERRATUM IMPORTANTE: la documentación oficial dice que el alias es
`/api/monitoring/` — ES INCORRECTO. El prefijo real es `/monitoring/`.
Este módulo es el ÚNICO lugar donde se construyen URLs upstream; jamás
armar rutas de la API de monitoreo fuera de aquí.
"""

from datetime import datetime

import requests

from .auth import NoAuth, StaticTokenAuth
from .datetimes import fmt_range_dt
from .exceptions import UpstreamError

MONITORING_PREFIX = "/monitoring"


class MonitoringClient:
    """Cliente tipado. Cada método corresponde a un endpoint del visor.

    Todos los métodos devuelven el contenido de `results` ya desempaquetado,
    o lanzan `UpstreamError(source, detail)` — nunca excepciones crudas de
    `requests` hacia arriba.
    """

    is_mock = False

    def __init__(self, base_url: str, auth=None, timeout: tuple[float, float] = (3.05, 8)):
        self.base_url = base_url.rstrip("/")
        self.auth = auth or NoAuth()
        self.timeout = timeout
        self.session = requests.Session()

    # --- plomería -----------------------------------------------------------

    def _url(self, path: str) -> str:
        return f"{self.base_url}{MONITORING_PREFIX}{path}"

    def _get(
        self,
        source: str,
        path: str,
        params: dict | None = None,
        read_timeout: float | None = None,
    ):
        timeout = (self.timeout[0], read_timeout) if read_timeout else self.timeout
        try:
            response = self.session.get(
                self._url(path),
                params=params,
                headers=self.auth.headers(),
                timeout=timeout,
            )
        except requests.RequestException as exc:
            raise UpstreamError(source, f"error de red: {exc.__class__.__name__}: {exc}") from exc

        if response.status_code != 200:
            raise UpstreamError(source, f"HTTP {response.status_code}")

        try:
            body = response.json()
        except ValueError as exc:
            raise UpstreamError(source, "la respuesta no es JSON") from exc

        # Envelope estándar {message, error, results, success}. Defensivo:
        # si el body no trae el envelope, se devuelve completo.
        if isinstance(body, dict) and "success" in body:
            if not body.get("success"):
                detail = body.get("error") or body.get("message") or "success=false"
                raise UpstreamError(source, str(detail))
            return body.get("results")
        return body

    # --- endpoints ------------------------------------------------------------

    def list_projects(self) -> list[dict]:
        """Proyectos minigranja para el dropdown del admin: [{id, name}]."""
        results = self._get("projects", "/project/", params={"minifarms": 1, "menu": 1})
        if isinstance(results, dict) and "data" in results:
            return results["data"]
        return results or []

    def project_detail(self, project_id: int) -> dict:
        return self._get("project_detail", f"/project_detail/{project_id}/")

    def tcu_status(self, project_id: int, read_timeout: float | None = None) -> dict:
        """{tcu_online_count, tcu_offline_count, tcus: {"<key str>": {...}}}

        `read_timeout` opcional: este endpoint puede tardar >20 s cuando la
        API espera TCUs offline en campo (visto en La Paz Verso)."""
        return self._get("tcus", f"/project/{project_id}/tcu_status/", read_timeout=read_timeout)

    def inverters(self, project_id: int) -> list[dict]:
        return self._get("inverters", f"/project/{project_id}/inverter/") or []

    def weather(self, project_id: int, date_from: datetime, date_to: datetime) -> dict:
        return self._get(
            "weather",
            f"/project/{project_id}/weather/",
            params={"date_from": fmt_range_dt(date_from), "date_to": fmt_range_dt(date_to)},
        )

    def relay(self, project_id: int) -> dict:
        return self._get("relay", f"/project/{project_id}/relay/")

    def quoia_history(self, project_id: int, init_date: datetime, end_date: datetime) -> dict:
        """Medidor frontera: {"<ts>": {value, unit}} acumulado."""
        return self._get(
            "meter",
            f"/project/{project_id}/quoia_measurements_history/",
            params={"init_date": fmt_range_dt(init_date), "end_date": fmt_range_dt(end_date)},
        )

    def shelter(self, project_id: int, date_from: datetime, date_to: datetime) -> dict:
        return self._get(
            "shelter",
            f"/project/{project_id}/shelter/",
            params={"date_from": fmt_range_dt(date_from), "date_to": fmt_range_dt(date_to)},
        )


def get_client():
    """Fábrica: mock o real según settings. Único punto de creación."""
    from django.conf import settings

    if settings.MONITORING_MOCK:
        from .mock import MockMonitoringClient

        return MockMonitoringClient(fail_sections=settings.MONITORING_MOCK_FAIL)

    if settings.MONITORING_API_TOKEN:
        auth = StaticTokenAuth(
            header=settings.MONITORING_AUTH_HEADER,
            template=settings.MONITORING_AUTH_TEMPLATE,
            token=settings.MONITORING_API_TOKEN,
        )
    else:
        auth = NoAuth()

    return MonitoringClient(
        base_url=settings.MONITORING_BASE_URL,
        auth=auth,
        timeout=(settings.MONITORING_TIMEOUT_CONNECT, settings.MONITORING_TIMEOUT_READ),
    )
