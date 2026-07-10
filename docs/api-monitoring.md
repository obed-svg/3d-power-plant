# API de monitoreo — Referencia de endpoints

> **ERRATUM IMPORTANTE**: la documentación original dice que las rutas están expuestas con prefijo `/api/` y alias `/api/monitoring/`. **El alias real es `/monitoring/`** (sin `/api/` adelante). Este proyecto usa exclusivamente el prefijo **`/monitoring/`**, centralizado en `backend/upstream/client.py`. Las rutas de abajo se documentan con su forma canónica `/api/...`; para consumirlas, reemplazar `/api/` por `/monitoring/`.

Notas generales:

- La mayoría de endpoints de negocio usan el envelope `{"message": "...", "error": null, "results": ..., "success": true}`.
- Cuando el código devuelve otro estado de éxito, como `201`, se documenta ese estado real.
- Timestamps con zona horaria `-05:00` (Colombia).

## Proyectos

### [GET] `/project/` → con prefijo: `/monitoring/project/`

Lista proyectos disponibles para el usuario, con filtros para minigranjas y formato compacto de menú.

Queryparams:
- `minifarms` opcional: `1` o `0`.
- `menu` opcional: `1` para devolver solo `id` y `name`, usado junto con `minifarms`.

Response 200:
```json
{
  "message": "OK",
  "error": null,
  "results": {
    "data": [
      {
        "id": 1,
        "name": "Minigranja 001",
        "lon": -74.1,
        "lat": 4.7,
        "plant_code": "PLANT-001",
        "weather_plant_code": "NE-001",
        "is_minifarm": true,
        "is_self_consumption": false,
        "installed_capacity": 999.5,
        "location": "Municipio"
      }
    ],
    "self_consumption": []
  },
  "success": true
}
```

### [GET] `/project/{project_id}/`

Información básica de un proyecto por su ID. Mismo shape de objeto que el listado.

### [GET] `/project_detail/{project_id}/`

Información técnica detallada.

Response 200 (results):
```json
{
  "id": 1,
  "name": "Minigranja 001",
  "lon": -74.1,
  "lat": 4.7,
  "installed_capacity": 999.5,
  "location": "Municipio",
  "grid_voltage": 13800,
  "grid_operator": "Operador",
  "panel_quantity": 1800,
  "panel_power": 550.0,
  "inverter_power": "100 kW",
  "inverter_quantity": 10,
  "generation": {
    "time": "2026-07-08 10:00:00",
    "value": 250.4,
    "unit": "kWh",
    "complete": true
  }
}
```

### [GET] `/company_projects/`

Lista los proyectos de la compañía del usuario autenticado. `results` = lista plana con el mismo shape de proyecto.

### [GET] `/project_summary/`

Resumen paginado para dashboards.

Queryparams: `page`, `page_size` (default 5).

Response 200 (results): `{generated_at, count, next, previous, items: [{project_id, project_name, power_kw, power_time, irradiance_w_m2, irradiance_time, irradiance_source, frontier_generation_kwh, frontier_generation_time}]}`

## TCU (trackers)

### [GET] `/project/{project_id}/tcu_status/`

Estado online/offline de las TCU de trackers del proyecto. **Las claves de `tcus` son strings** (`"1"`, `"13"`). `setpoint`/`actual` = ángulos en grados.

Response 200:
```json
{
  "message": "OK",
  "error": null,
  "results": {
    "tcu_online_count": 1,
    "tcu_offline_count": 1,
    "tcus": {
      "1": {
        "status": "online",
        "setpoint": 0.0,
        "actual": 0.1,
        "time": "2026-07-08 10:00:00"
      },
      "2": {
        "status": "offline",
        "setpoint": null,
        "actual": null,
        "time": null
      }
    }
  },
  "success": true
}
```

## Inversores

### [GET] `/project/{project_id}/inverter/`

Lista los inversores activos con estado, potencia, eficiencia, temperatura y hora de última medición.

Response 200 (results):
```json
[
  {
    "id": 10,
    "dev_name": "Inversor 1",
    "state": 512,
    "power": 48.5,
    "efficiency": 98.1,
    "temperature": 45.2,
    "time": "2026-07-08 10:00:00"
  }
]
```

### [GET] `/project/{project_id}/inverter/{inverter_id}/`

Un inversor específico; mismo shape del item de la lista.

### [GET] `/inverter/{id}/`

Mediciones históricas de un inversor.

Queryparams (requeridos): `date_from`/`date_to` (`YYYY-MM-DD`), `variable` (una o varias separadas por coma: `ab_u`, `bc_u`, `ca_u`, `vp1..3`, `cp1..3`, `app1..3`, `pfp1..3`).

## Clima

### [GET] `/project/{project_id}/weather/`

Variables meteorológicas desde la estación asociada o fuentes externas.

Queryparams (requeridos): `date_from`, `date_to` — fecha-hora `YYYY-MM-DD HH:MM:SS-05:00` o ISO equivalente.

Response 200 (results):
```json
{
  "irradiation": {"2026-07-08 10:00:00": 850.2},
  "temperature": {"2026-07-08 10:00:00": 28.5},
  "wind_speed": {"2026-07-08 10:00:00": 3.1},
  "unit": {"irradiation": "W/m2", "temperature": "C", "wind_speed": "m/s"}
}
```

## Reconectador (relay)

### [GET] `/project/{project_id}/relay/`

Medición reciente del reconectador con variables derivadas.

Response 200 (results):
```json
{
  "time": "2026-07-08 10:00:00",
  "i_a": 12.1, "i_b": 12.0, "i_c": 11.9,
  "u_a": 13800, "u_b": 13810, "u_c": 13790,
  "f_abc": 60,
  "kva": 250, "kw": 240, "pf": 0.96,
  "v_three_phase": 13800.0,
  "p_three_phase": 240.0,
  "active": true
}
```

### [GET] `/project/{project_id}/relay/historical/`

Queryparams (requeridos): `start_date`/`end_date` (`YYYY-MM-DD HH:MM:SS`), `vars` (coma: ej. `u_a,u_b,u_c,kw`). Opcional `export_format=xlsx`.

### [POST] `/project/{project_id}/relay/set-status/` y `/relay/set-status-third/`

Payload `{"status_to_set": "ON"|"OFF"}`. **Fuera de alcance v1 (visor de solo lectura).**

## Medidor frontera (GAIA/Quoia)

### [GET] `/project/{project_id}/quoia_measurements/`

Queryparams: `var` requerido (ej. `c`, `v`), `total` opcional (`1` suma fases), `date_from`/`date_to` opcionales (`YYYY-MM-DD`), `export_format` opcional.

### [GET] `/project/{project_id}/quoia_measurements_history/`

Histórico de energía acumulada.

Queryparams (requeridos): `init_date`, `end_date`.

Response 200 (results):
```json
{
  "2026-07-08 10:00:00": {"value": 250.4, "unit": "kWh"}
}
```

## Shelter

### [GET] `/project/{project_id}/shelter/`

Mediciones eléctricas y ambientales del shelter (Zentrack). Claves = nombres humanos de variable con `unit` embebida.

Queryparams: `date_from`/`date_to` opcionales (`YYYY-MM-DD` o `YYYY-MM-DD HH:MM:SS-05:00`; default = día actual).

Response 200 (results):
```json
{
  "PM1 - V fase A (Secundaria)": {"unit": "V", "2026-07-08 10:00:00": 277.1},
  "PM1 - Frecuencia (Secundaria)": {"unit": "Hz", "2026-07-08 10:00:00": 60.0}
}
```

## Energía y otros (referencia, no usados por el visor v1)

- `[GET] /project/{id}/energy/?granularity=hour|day|month&date_from&date_to` — energía generada; results con `unit` y `points: [{time, kwh}]`.
- `[GET] /project/{id}/generation/?start_date&end_date` — generación desde contador acumulado (sin envelope estándar).
- `[GET] /project/{id}/power/?total_power=1&power=active_power` — potencia + irradiancia.
- `[GET] /project/{id}/measurement/?variable=cp1` — series de variables eléctricas.
- `[GET] /project/{id}/measurements-dc/?inverter&variable=vs|cs` — DC por string.
- `[GET] /project/{id}/performance_ratio/` y `/historical/` — PR en ventanas de 15 min / horario.
- `[GET] /project_availability/` y `/project_availability_detail/{id}/` — disponibilidad y detalle por inversor/strings.
- `[GET] /project/{id}/exclusions/` (+`/types/`, POST) — exclusiones de PR.
- `[GET] /project_detail/{project_name}/reference_voltage/` — voltajes de referencia por equipo.
- `[GET] /docs/` y `/docs/{doc_id}/` — documentos técnicos.

Muchos endpoints de series aceptan `export_format=xlsx` para descargar Excel en lugar de JSON.
