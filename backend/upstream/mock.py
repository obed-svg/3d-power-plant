"""
Cliente mock: misma interfaz que `MonitoringClient`, datos simulados
realistas sin red ni credenciales (`MONITORING_MOCK=1`).

Dinamismo:
- `actual`/`setpoint` de las TCU siguen una curva solar según la hora de
  Bogotá (−50° al amanecer → +50° al atardecer) con ruido por TCU.
- 2 TCUs offline (claves en OFFLINE_TCUS) y 1 atascada a −90° (STUCK_TCU)
  para probar los estados visuales.
- Potencias/temperaturas con jitter determinista por minuto (tests estables).

`MONITORING_MOCK_FAIL=relay,shelter` hace que esas secciones lancen
`UpstreamError`, igual que si la API real fallara.
"""

import json
import math
import random
from datetime import datetime, timedelta
from pathlib import Path

from .datetimes import fmt_data_ts, now_bogota
from .exceptions import UpstreamError

FIXTURES_DIR = Path(__file__).parent / "fixtures"

TCU_COUNT = 20
OFFLINE_TCUS = {"7", "16"}
STUCK_TCU = "3"

# Cuántos puntos como máximo generan las series de rango (weather/shelter).
MAX_SERIES_POINTS = 500


def _hour_of_day(now: datetime) -> float:
    return now.hour + now.minute / 60 + now.second / 3600


def solar_angle(now: datetime) -> float:
    """Ángulo ideal del tracker con la convención de la API REAL (confirmada
    contra Paso Norte, 2026-07-11 17:10: actual=+27° con sol al oeste):
    − = este (mañana), + = oeste (tarde). −50° (6 h) → +50° (18 h); 0° stow."""
    h = _hour_of_day(now)
    if 6.0 <= h <= 18.0:
        return round(-50.0 + (h - 6.0) / 12.0 * 100.0, 1)
    return 0.0


def irradiance(now: datetime) -> float:
    """W/m² aproximada: campana senoidal 6 h→18 h con pico ~950."""
    h = _hour_of_day(now)
    if 6.0 <= h <= 18.0:
        return round(950.0 * math.sin(math.pi * (h - 6.0) / 12.0), 1)
    return 0.0


def _rng(*parts) -> random.Random:
    """RNG determinista por (clave, minuto): valores estables dentro del minuto."""
    return random.Random(":".join(str(p) for p in parts))


class MockMonitoringClient:
    is_mock = True

    def __init__(self, fail_sections=None):
        self.fail_sections = set(fail_sections or [])

    def _maybe_fail(self, section: str):
        if section in self.fail_sections:
            raise UpstreamError(section, "sección simulada como caída (MONITORING_MOCK_FAIL)")

    @staticmethod
    def _load(name: str):
        return json.loads((FIXTURES_DIR / name).read_text())

    # --- endpoints ------------------------------------------------------------

    def list_projects(self) -> list[dict]:
        self._maybe_fail("projects")
        return [{"id": p["id"], "name": p["name"]} for p in self._load("projects.json")]

    def project_detail(self, project_id: int) -> dict:
        self._maybe_fail("project_detail")
        projects = {p["id"]: p for p in self._load("projects.json")}
        project = projects.get(project_id, list(projects.values())[0])
        now = now_bogota()
        return {
            **project,
            "grid_voltage": 13800,
            "grid_operator": "Operador Demo",
            "panel_quantity": 1800,
            "panel_power": 550.0,
            "inverter_power": "100 kW",
            "inverter_quantity": 5,
            "generation": {
                "time": fmt_data_ts(now),
                "value": round(irradiance(now) * 0.9, 1),
                "unit": "kWh",
                "complete": True,
            },
        }

    def tcu_status(self, project_id: int, read_timeout: float | None = None) -> dict:
        self._maybe_fail("tcus")
        now = now_bogota()
        base = solar_angle(now)
        minute = now.strftime("%Y%m%d%H%M")
        tcus: dict[str, dict] = {}
        online = offline = 0
        for i in range(1, TCU_COUNT + 1):
            key = str(i)
            if key in OFFLINE_TCUS:
                tcus[key] = {"status": "offline", "setpoint": None, "actual": None, "time": None}
                offline += 1
                continue
            rng = _rng("tcu", key, minute)
            setpoint = round(base + rng.uniform(-1.5, 1.5), 1)
            if key == STUCK_TCU:
                actual = -90.0  # atascada en stow: setpoint ≠ actual visible
            else:
                actual = round(setpoint + rng.uniform(-0.6, 0.6), 1)
            tcus[key] = {
                "status": "online",
                "setpoint": setpoint,
                "actual": actual,
                "time": fmt_data_ts(now),
            }
            online += 1
        return {"tcu_online_count": online, "tcu_offline_count": offline, "tcus": tcus}

    def inverters(self, project_id: int) -> list[dict]:
        self._maybe_fail("inverters")
        now = now_bogota()
        minute = now.strftime("%Y%m%d%H%M")
        scale = irradiance(now) / 950.0
        items = []
        for raw in self._load("inverters.json"):
            rng = _rng("inv", raw["id"], minute)
            items.append(
                {
                    "id": raw["id"],
                    "dev_name": raw["dev_name"],
                    "state": raw["state"],
                    "power": round(raw["base_power"] * scale * rng.uniform(0.92, 1.0), 1),
                    "efficiency": raw["efficiency"],
                    "temperature": round(raw["base_temperature"] + 8 * scale + rng.uniform(-1, 1), 1),
                    "time": fmt_data_ts(now),
                }
            )
        return items

    def weather(self, project_id: int, date_from: datetime, date_to: datetime) -> dict:
        self._maybe_fail("weather")
        irradiation: dict[str, float] = {}
        temperature: dict[str, float] = {}
        wind_speed: dict[str, float] = {}
        for ts in self._series_range(date_from, date_to):
            key = fmt_data_ts(ts)
            rng = _rng("weather", key)
            irr = irradiance(ts)
            irradiation[key] = irr
            temperature[key] = round(22.0 + 9.0 * (irr / 950.0) + rng.uniform(-0.5, 0.5), 1)
            wind_speed[key] = round(2.5 + rng.uniform(-1.5, 3.0), 1)
        return {
            "irradiation": irradiation,
            "temperature": temperature,
            "wind_speed": wind_speed,
            "unit": {"irradiation": "W/m2", "temperature": "C", "wind_speed": "m/s"},
        }

    def relay(self, project_id: int) -> dict:
        self._maybe_fail("relay")
        now = now_bogota()
        rng = _rng("relay", now.strftime("%Y%m%d%H%M"))
        scale = irradiance(now) / 950.0
        kw = round(850.0 * scale * rng.uniform(0.9, 1.0), 1)
        current = round(kw / (13.8 * math.sqrt(3) * 0.96), 1) if kw else 0.0
        return {
            "time": fmt_data_ts(now),
            "i_a": current,
            "i_b": round(current * rng.uniform(0.98, 1.02), 1),
            "i_c": round(current * rng.uniform(0.98, 1.02), 1),
            "u_a": 13800 + rng.randint(-40, 40),
            "u_b": 13800 + rng.randint(-40, 40),
            "u_c": 13800 + rng.randint(-40, 40),
            "f_abc": 60,
            "kva": round(kw / 0.96, 1),
            "kw": kw,
            "pf": 0.96,
            "v_three_phase": 13800.0,
            "p_three_phase": kw,
            "active": True,
        }

    def quoia_history(self, project_id: int, init_date: datetime, end_date: datetime) -> dict:
        self._maybe_fail("meter")
        # Registro acumulado: crece con la energía "generada" cada hora.
        base = 152_340.0  # acumulado histórico ficticio
        accumulated = base
        points: dict[str, dict] = {}
        ts = init_date.replace(minute=0, second=0, microsecond=0)
        while ts <= end_date:
            accumulated += round(irradiance(ts) * 0.85, 1)  # kWh de esa hora
            points[fmt_data_ts(ts)] = {"value": round(accumulated, 1), "unit": "kWh"}
            ts += timedelta(hours=1)
        return points

    def shelter(self, project_id: int, date_from: datetime, date_to: datetime) -> dict:
        self._maybe_fail("shelter")
        variables = {
            "PM1 - V fase A (Secundaria)": ("V", 277.0, 2.0),
            "PM1 - V fase B (Secundaria)": ("V", 277.0, 2.0),
            "PM1 - Frecuencia (Secundaria)": ("Hz", 60.0, 0.05),
            "Temperatura interna shelter": ("C", 27.0, 1.5),
        }
        out: dict[str, dict] = {}
        series = list(self._series_range(date_from, date_to))
        for name, (unit, center, spread) in variables.items():
            data: dict = {"unit": unit}
            for ts in series:
                rng = _rng("shelter", name, fmt_data_ts(ts))
                data[fmt_data_ts(ts)] = round(center + rng.uniform(-spread, spread), 2)
            out[name] = data
        return out

    # --- helpers ---------------------------------------------------------------

    @staticmethod
    def _series_range(date_from: datetime, date_to: datetime):
        """Timestamps cada 5 min dentro del rango (acotado a MAX_SERIES_POINTS)."""
        step = timedelta(minutes=5)
        total = max(1, min(int((date_to - date_from) / step), MAX_SERIES_POINTS))
        for i in range(total + 1):
            ts = date_from + i * step
            if ts > date_to:
                break
            yield ts
