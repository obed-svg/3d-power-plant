"""
Fechas/horas para la API de monitoreo.

Todos los quirks de formato viven aquí: la API espera rangos con offset
`-05:00` (Colombia, sin DST) y algunos endpoints usan nombres de parámetros
distintos (`date_from/date_to` vs `init_date/end_date`) — eso lo resuelven
los métodos tipados del cliente; aquí solo se formatea.
"""

from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

BOGOTA = ZoneInfo("America/Bogota")

# La doc muestra 'YYYY-MM-DD HH:MM:SS-05:00'. Bogotá es UTC-5 fijo (sin DST),
# así que el sufijo es constante. Cambiar aquí si la API real difiere.
_RANGE_SUFFIX = "-05:00"


def now_bogota() -> datetime:
    return datetime.now(BOGOTA)


def fmt_range_dt(dt: datetime) -> str:
    """Formato para parámetros de rango (date_from/date_to, init/end_date)."""
    return dt.strftime("%Y-%m-%d %H:%M:%S") + _RANGE_SUFFIX


def fmt_data_ts(dt: datetime) -> str:
    """Formato de timestamps DE DATOS como los devuelve la API (sin offset)."""
    return dt.strftime("%Y-%m-%d %H:%M:%S")


def today_window() -> tuple[datetime, datetime]:
    """Desde las 00:00 de hoy (Bogotá) hasta ahora. Usado por el medidor."""
    now = now_bogota()
    start = datetime.combine(now.date(), time.min, tzinfo=BOGOTA)
    return start, now


def last_minutes_window(minutes: int = 60) -> tuple[datetime, datetime]:
    """Últimos N minutos. Usado por clima y shelter."""
    now = now_bogota()
    return now - timedelta(minutes=minutes), now
