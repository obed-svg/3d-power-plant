# Plan — Visor 3D de Minigranjas Solares

## Contexto

Solenium opera minigranjas solares (trackers de eje único con TCU, inversores, estación meteorológica, reconectador/relay, medidor frontera, shelter) monitoreadas por una API REST existente. Se quiere una **representación 3D web tipo SCADA** (referencia: captura "Solar Tracker SCADA" y plano La Vaquería) donde el operador:

- Navegue libremente como en un videojuego (órbita + modo vuelo WASD).
- Vea datos en vivo por equipo al pasar el cursor, o todos a la vez (toggle de etiquetas tipo cards TCU).
- Vea con claridad qué datos están disponibles y cuáles no (la API puede fallar por secciones, de forma parcial).

La geometría de cada granja **se configura en el admin de Django** (no importa la escala real, es representación): grilla de filas × posiciones, celdas vacías, número de TCU por tracker (pueden estar fuera de orden), paneles 1P/2P, inversores por fila. El repo está vacío (solo `README.md` y `docs/` con el plano PDF) — proyecto greenfield.

**Decisiones confirmadas con el usuario:**
- Frontend: **React + Three.js (React Three Fiber + drei)**, Vite + TypeScript. (React Native descartado: es para móvil nativo; la web corre en desktop y tablet.)
- Auth contra la API upstream: **token estático por variable de entorno** (+ modo **mock** para desarrollo sin credenciales).
- Visor **protegido con login de Django**.
- Prefijo real de la API: **`/monitoring/`** (la doc dice `/api/monitoring/` por error — se centraliza en el cliente HTTP).

## Arquitectura

```
┌─────────────┐   /viewer/api/*    ┌──────────────────┐   /monitoring/*   ┌─────────────┐
│ SPA React    │ ◄────────────────► │ Django           │ ◄───────────────► │ API upstream │
│ R3F (3D)     │  layout + live     │ · app `farms`    │  token estático   │ (existente)  │
│              │  (polling ~30 s)   │ · admin wizard   │  fan-out paralelo │              │
└─────────────┘                    │ · BFF + cache    │  + mock opcional  └─────────────┘
        ▲ servido por Django (build) └──────────────────┘
```

- **Django** (proyecto `config`) con 3 apps de responsabilidad clara:
  - `farms`: modelos de configuración de escena + admin con wizard de layout.
  - `upstream`: cliente de la API de monitoreo (prefijo `/monitoring/`, auth, mock) — todo el I/O externo vive aquí.
  - `bff`: endpoints de agregación para el visor (sin modelos), envelope de disponibilidad por sección.
- **Frontend** (`frontend/`): consume `layout` (estático) + `live` (polling), renderiza la escena y el HUD.

## Persistencia — qué guarda la DB y qué NO

**La base de datos almacena únicamente configuración de escena** (lo que se edita en el admin): granjas, grilla, trackers y sus claves TCU, 1P/2P, inversores. **Los datos que vienen de la API nunca se persisten**: el BFF los pide bajo demanda y los retiene solo en **cache en memoria RAM** (LocMem de Django) en dos niveles:

- *fresh* (~20 s): evita llamadas duplicadas a la API cuando hay varias pestañas/usuarios (el polling es cada ~30 s).
- *last-good* (~1 h, también RAM): último dato bueno por sección → si la API falla momentáneamente, el visor muestra el dato viejo marcado como **"obsoleto"** (chip ámbar con hora) en lugar de quedar en blanco.

Nada de esto toca la DB; un reinicio del servidor limpia el cache y se vuelve a consultar. No hay históricos locales.

## Stack

- Python 3.12, Django 5.x, `requests`, `whitenoise`, `python-dotenv`. SQLite por defecto. `TIME_ZONE = America/Bogota`.
- Node 20+, Vite, React 18, TypeScript, `three`, `@react-three/fiber`, `@react-three/drei`, `zustand`, `@tanstack/react-query`.

## Modelo de datos (app `farms` — solo configuración)

Convención: `row`/`col` en base 1 (los operadores piensan "Fila 1..13", "Posición 1..2").

- **`Farm`**: `name`, `slug` (unique), `upstream_project_id` (int, unique), `upstream_project_name` (cache del nombre), `rows` (filas), `cols` (máx. posiciones por fila), `default_panel_type` (`1P`/`2P`), `display_order` (orden de tabs), `is_active`, timestamps.
- **`Tracker`**: `farm` FK, `row`, `col`, `tcu_key` (CharField — clave **string exacta** del dict `tcus` de la API, ej. `"13"`; blank = sin asignar), `panel_type` (`""` hereda / `1P` / `2P`).
  Constraints: `unique(farm, row, col)`; `unique(farm, tcu_key)` cuando `tcu_key != ""`; `row/col >= 1`.
- **`Inverter`**: `farm` FK, `row` (fila en cuya cabecera se ubica), `upstream_inverter_id` (int, null — id del inversor en la API para enlazar datos), `name` (cache del `dev_name`).
  Constraints: `unique(farm, row)`; `unique(farm, upstream_inverter_id)` cuando no es null.
- Equipos fijos (medidor, estación, relay, shelter): **sin modelo** — exactamente uno por granja, posición convencional fija en la escena, datos enlazados vía `upstream_project_id`.
- Validación de rango (`row <= farm.rows`, etc.) en el sync del layout + `clean()`; encoger la grilla borra equipos fuera de rango (con confirm en el JS).

Semántica de grilla: una **fila** es una línea de trackers colineales (extremo con extremo); las **posiciones** ("columnas") son los slots a lo largo de la fila. Ej. La Vaquería: 13 filas × 2 posiciones; 6 filas con 1 tracker, 7 con 2.

## Admin — wizard en el orden pedido

1. **Crear granja + enlazar proyecto**: `FarmForm` con `upstream_project_id` como `TypedChoiceField` poblado en `__init__` desde `GET /monitoring/project/?minifarms=1&menu=1` (resultado cacheado ~5 min, timeout corto); si la API falla → conserva el campo numérico manual con help text "API no disponible, ingrese el ID manualmente". Guarda `upstream_project_name`.
2. **Filas y posiciones** en el mismo form (`rows`, `cols`).
3–6. Botón **"Configurar layout 3D"** en el change view → vistas custom del ModelAdmin (`get_urls`, con `admin_view()` = auth staff + CSRF gratis):
   - `<id>/layout-editor/` — template que extiende `admin/base_site.html`, layout inicial embebido con `json_script`, JS vanilla en un archivo (~300 líneas, sin build).
   - `<id>/layout-data/` (GET) — layout canónico + `tcu_options` (claves en vivo de `tcu_status`, decoradas "13 (online)", ya usadas deshabilitadas) + `inverter_options` (de `/inverter/`); si upstream falla → `available:false` y el JS degrada a inputs de texto libre.
   - `<id>/layout-save/` (POST JSON) — valida (duplicados de TCU, celdas fuera de rango, inversores duplicados) + sync transaccional con diff (crea/actualiza/borra) + **responde el estado canónico** que el JS re-renderiza → el servidor siempre es la fuente de verdad, el JS se mantiene tonto.
   - Interacción de la grilla: inputs de filas/posiciones regeneran la tabla preservando celdas que se solapan; click en celda alterna tracker/vacío; celda activa muestra select de TCU + select 1P/2P/por-defecto; cabecera de fila: checkbox inversor + select de inversor upstream.
   - Inlines estándar (`TrackerInline`, `InverterInline`, colapsados) como plan B de edición.

## BFF para el visor (app `bff`, `/api/…` propio, todo tras `login_required`)

- `GET /api/farms/` → lista para tabs + `poll_seconds` (el servidor controla la cadencia de polling).
- `GET /api/farms/<slug>/layout/` → config estática desde la DB (sin llamadas upstream): `{grid:{rows,cols}, default_panel_type, trackers:[{row,col,tcu_key,panel_type}], inverters:[{row,upstream_inverter_id,name}]}`.
- `GET /api/farms/<slug>/live/` → cada sección con el mismo envelope:
  ```json
  {
    "generated_at": "…",
    "sections": {
      "tcus":      {"available": true,  "stale": false, "fetched_at": "…", "data": {…}, "error": null},
      "inverters": {"available": true,  "stale": true,  "fetched_at": "…(viejo)", "data": {…}, "error": "timeout"},
      "relay":     {"available": false, "stale": false, "fetched_at": null, "data": null, "error": "timeout"},
      "weather": {}, "meter": {}, "shelter": {}
    }
  }
  ```
  - **Fan-out paralelo** (`ThreadPoolExecutor`, 6 workers, timeout `(3.05, 8)` por llamada); cada sección captura su excepción → nunca 500, nunca tumba el resto.
  - **Cache dos niveles en RAM** (ver sección Persistencia): fresh 20 s + last-good 1 h → estados `disponible` / `obsoleto (stale)` / `caído`.
  - Ventanas de tiempo: `weather`/`shelter` → últimos 60 min, se entrega el último punto por variable con unidad; `meter` → `quoia_measurements_history` de hoy (Bogotá), `today_kwh = último − primero` exponiendo también los crudos first/last (la semántica del acumulado es supuesto a verificar).
- El SPA se sirve tras login de Django (catch-all TemplateView excluyendo `/static/`, `/admin/`, `/api/`).

## Cliente upstream + mock (app `upstream`)

- `client.py`: `MonitoringClient` con `requests.Session` compartida; **el erratum vive en un solo lugar**: `MONITORING_PREFIX = "/monitoring"` con comentario ("la doc dice /api/monitoring/ — es incorrecto; jamás construir URLs upstream fuera de este módulo"). Métodos tipados: `list_projects()`, `tcu_status(id)`, `inverters(id)`, `weather(id, from, to)`, `relay(id)`, `quoia_history(id, init, end)`, `shelter(id, from, to)`. Envelope `{success, results}` desempaquetado en un solo `_get()` → `UpstreamError(source, detail)` en fallo.
- `auth.py`: estrategia intercambiable — `StaticTokenAuth` con **header y formato configurables** (`MONITORING_AUTH_HEADER=Authorization`, `MONITORING_AUTH_TEMPLATE="Bearer {token}"` — no sabemos si es `Bearer`, `Token` u otro header) + `NoAuth`; seam listo para `LoginSessionAuth` si algún día cambia.
- `datetimes.py`: formato `-05:00` y ventanas (hoy Bogotá, últimos 60 min) como constantes de módulo — un quirk se arregla en una línea.
- `mock.py` (`MONITORING_MOCK=1`): misma interfaz, fixtures realistas (proyecto tipo La Vaquería: 20 TCUs, 5 inversores) con dinamismo — `actual` sigue una curva solar según la hora de Bogotá ± ruido por TCU, 2 TCUs offline, potencias con jitter; `MONITORING_MOCK_FAIL=relay,shelter` simula secciones caídas (+ `?mock_fail=` en `/live/` solo en DEBUG para toggles rápidos).
- Comando `manage.py check_upstream --project-id N`: prueba cada endpoint contra la API real y reporta estado por endpoint — el día que lleguen las credenciales valida auth + prefijo + formatos de fecha de un tiro.
- Env vars: `MONITORING_BASE_URL`, `MONITORING_API_TOKEN`, `MONITORING_AUTH_HEADER`, `MONITORING_AUTH_TEMPLATE`, `MONITORING_MOCK`, `MONITORING_MOCK_FAIL`, `BFF_CACHE_TTL`, `VIEWER_POLL_SECONDS`.

## Frontend 3D

- **Datos**: `@tanstack/react-query` — `farms` y `layout` (staleTime largo), `live` con `refetchInterval` (~30 s, configurable). `zustand` para UI (granja activa, modo cámara, toggle etiquetas, entidad hovered).
- **Escena** (`<Canvas>`): cielo/luces/suelo; `FarmScene` construye desde `layout`:
  - `TrackerMesh`: grupo con piers + torque tube + slab de paneles; **rotación sobre el eje largo = ángulo `actual`** (lerp suave en `useFrame`); ancho del slab según **1P/2P**; color de estado (online → paneles azul oscuro; offline/sin datos → gris desaturado + badge "Sin datos").
  - `InverterMesh` en la cabecera de su fila; misma lógica de color por disponibilidad.
  - `FixedEquipmentCluster` en una esquina fija: shelter (contenedor), relay (poste con caja), medidor frontera (gabinete), estación meteorológica (mástil) — posiciones convencionales, no a escala.
- **Interacción**: `onPointerOver/Out` de R3F (raycast integrado, `stopPropagation`) escribe `hovered` en el store + highlight emissive; el **tooltip es un div HTML del HUD** posicionado por `pointermove` sobre el wrapper del canvas (no jitter con la cámara, costo cero). Tecla **L** o botón → **etiquetas-todas**: cards `drei <Html>` sobre cada tracker (n.º TCU, punto de estado, `actual`°) como el SCADA de referencia. A 20–100 trackers no hace falta instancing (umbral documentado ~150 → troika-text / InstancedMesh).
- **Animación de ángulo**: target en un ref al cambiar el dato + `THREE.MathUtils.damp` en `useFrame` — sin estado React por frame.
- **Controles**: `OrbitControls` por defecto; tecla **F** o botón → modo vuelo (`PointerLockControls` + hook `useWasd`: WASD/QE, Shift = rápido, clamp de altura y límites de escena). Al perder pointer lock (Esc) → overlay "Clic para continuar".
- **HUD** (React, fuera del canvas, en español): tabs de granjas, cards resumen (viento, TCUs online x/y, última actualización), **chips de disponibilidad por sección** (verde ok / ámbar "obsoleto · hace N min" / rojo caído), leyenda de estados, toggles (etiquetas, modo cámara).

## Estructura de archivos

```
3d-power-plant/
├─ backend/
│  ├─ manage.py
│  ├─ requirements.txt      # Django>=5,<6; requests; whitenoise; python-dotenv; gunicorn
│  ├─ .env.example
│  ├─ config/               # settings.py (env, TZ Bogotá), urls.py (admin, /api/, catch-all SPA), wsgi.py
│  ├─ farms/                # SOLO configuración de escena
│  │  ├─ models.py          # Farm, Tracker, Inverter
│  │  ├─ forms.py           # FarmForm (dropdown proyectos upstream con fallback)
│  │  ├─ admin.py           # FarmAdmin: get_urls → layout-editor/-data/-save; inlines plan B
│  │  ├─ layout.py          # serialización + sync transaccional del layout
│  │  ├─ templates/admin/farms/farm/layout_editor.html
│  │  ├─ static/farms/admin/layout_editor.js|css
│  │  └─ tests/
│  ├─ upstream/             # TODO el I/O contra la API de monitoreo
│  │  ├─ client.py          # MonitoringClient (prefijo /monitoring aquí y solo aquí)
│  │  ├─ auth.py            # NoAuth / StaticTokenAuth (header+template por env)
│  │  ├─ mock.py            # MockMonitoringClient (fixtures + dinamismo + fallas)
│  │  ├─ datetimes.py       # formatos -05:00, ventanas Bogotá
│  │  ├─ fixtures/*.json
│  │  ├─ management/commands/check_upstream.py
│  │  └─ tests/
│  └─ bff/                  # agregación para el visor (sin modelos)
│     ├─ aggregator.py      # fan-out + envelope + cache fresh/last-good
│     ├─ views.py, urls.py  # /api/farms/, /layout/, /live/
│     └─ tests/
├─ frontend/
│  ├─ vite.config.ts        # dev proxy /api → :8000; base '/static/'
│  └─ src/
│     ├─ api/               # client.ts, types.ts (espejo exacto del JSON del BFF)
│     ├─ state/uiStore.ts   # zustand: granja activa, modo cámara, labelsAll, hovered
│     ├─ hooks/             # useLive.ts, useWasd.ts
│     ├─ scene/             # FarmScene, Fila, Tracker, InverterBox, FixedEquipment,
│     │                     # Ground, ControlsSwitcher, TrackerLabels, constants.ts (ANGLE_SIGN)
│     └─ hud/               # Hud, FarmTabs, SourceChips, Tooltip, Legend, strings.ts (español)
├─ docs/                    # (existente) plano La Vaquería
├─ ROADMAP.md               # estado del desarrollo por loops (lo crea T0)
└─ README.md
```

## Dev / Prod

- **Dev**: `python manage.py runserver :8000` + `npm run dev` (Vite :5173 con proxy solo de `/api` → :8000; el admin se usa directo en :8000/admin — proxiar `/admin` por Vite rompe CSRF/redirects).
- **Prod** (un solo despliegue Django, same-origin → sin CORS):
  1. `vite.config.ts` con `base: '/static/'` → `npm run build` → `frontend/dist/`.
  2. `STATICFILES_DIRS = [frontend/dist]`, WhiteNoise `CompressedStaticFilesStorage` (sin Manifest — Vite ya hashea), `TEMPLATES.DIRS += [frontend/dist]` para servir `index.html` como template.
  3. `urls.py`: `/admin/`, `/api/`, y catch-all `re_path(r"^(?!static/|admin/|api/).*$", login_required(TemplateView(index.html)))`.
  4. `collectstatic && migrate && gunicorn config.wsgi`.
- `README.md` con setup completo, `.env.example` documentado y guía del wizard del admin.

## Verificación

1. **Tests backend** (`manage.py test`):
   - `upstream`: desempaquetado de envelope, `success:false`/timeout → `UpstreamError`, header de auth por template, prefijo `/monitoring/`, mock coherente + `MOCK_FAIL`.
   - `bff`: todo ok → 6 envelopes `available:true`; una sección caída → solo ella `available:false`, resto intacto, nunca 500; last-good → `stale:true` con `fetched_at` viejo; TTL fresco no re-consulta upstream.
   - `farms`: sync del layout (crear/mover/borrar, TCU duplicado → 400, encogido de grilla borra huérfanos), dropdown degrada a manual si upstream falla.
2. **E2E manual con `MONITORING_MOCK=1`**: crear "La Vaquería" (13 filas × 2 posiciones; 6 filas de 1 tracker, 7 de 2 = 20 trackers; 5 inversores en filas 2/5/8/11/13; TCUs fuera de orden; 2 trackers en 1P) desde el wizard, guardar/recargar/verificar persistencia; abrir el visor: tabs, ángulos animando con la curva solar del mock, 2 TCUs offline en rojo, hover sobre cada tipo de equipo, etiquetas-todas (L), modo vuelo (F, WASD, Esc recupera), HUD "TCUs 18/20"; con `MONITORING_MOCK_FAIL="relay,shelter"` → chips rojos + relay/shelter grises "Sin datos", resto intacto; al quitar el flag los chips se recuperan en un poll.
3. **Build prod**: `npm run build` + `collectstatic` + `DEBUG=0` smoke (login → SPA por whitenoise, `/api/farms/` ok, admin ok).

## Ejecución con `/loop` (desarrollo iterativo autónomo)

El desarrollo se ejecuta con el skill `/loop` (auto-ritmo, sin intervalo fijo): cada iteración completa **una tarea del backlog**, la verifica y commitea. La arquitectura del plan está diseñada para eso:

**Artefacto de estado en el repo — `ROADMAP.md`** (raíz): checklist ordenado con criterio de aceptación y comando de verificación por tarea. Es la fuente de verdad del progreso: vive en el repo + git history, **no en la conversación** → resiliente a compaction/pérdida de contexto entre iteraciones. La primera iteración lo crea a partir de este plan.

**Protocolo por iteración:**
1. Leer `ROADMAP.md` → tomar la **primera tarea pendiente**.
2. Implementarla (si resulta muy grande, dividirla en el propio ROADMAP y completar la primera parte).
3. Correr su **verificación exacta** (tests/build/check).
4. Verde → marcar checkbox, commit pequeño (`feat(scope): … [Tn]`). Rojo → arreglar antes de avanzar. **Regla de oro: ninguna iteración termina con el repo en rojo.**
5. Continuar con la siguiente o `ScheduleWakeup` según presupuesto; backlog vacío → checklist E2E final y fin del loop.

**Verificación en tareas de frontend:** el gate automático del loop es `npm run build` + tests unitarios de lógica; la QA visual no bloquea el loop — cada tarea F deja una nota "revisión visual pendiente" en `ROADMAP.md` para que el usuario la haga async y reporte ajustes.

**Arranque:** tras aprobar este plan → `/loop Ejecuta la siguiente tarea pendiente de ROADMAP.md según el protocolo definido allí; verifica y commitea`.

## Backlog (tareas loop-sized, en orden)

| # | Tarea | Verificación |
|---|-------|--------------|
| T0 | `ROADMAP.md` (este backlog + protocolo) + `.gitignore` | commit limpio |
| B1 | Scaffold Django: `config` + apps `farms`/`upstream`/`bff`, settings por env (dotenv), TZ Bogotá, whitenoise | `manage.py check` + boot de `runserver` |
| B2 | Modelos `Farm`/`Tracker`/`Inverter` + migraciones + inlines básicos en admin | `manage.py test farms` (constraints unique, 1-based) |
| B3 | App `upstream` completa: client (prefijo `/monitoring/`), auth por env, datetimes, **mock** con fixtures, `check_upstream` | `manage.py test upstream` (prefijo, header, envelope, `MOCK_FAIL`) + `check_upstream` en mock todo-OK |
| B4 | `FarmForm`: dropdown de proyectos upstream (cache 5 min) con fallback manual | tests (API ok / caída → IntegerField con help text) |
| B5 | `farms/layout.py` + vistas `layout-editor/-data/-save`: sync transaccional con diff y estado canónico | tests sync: crear/mover/borrar, TCU duplicado, encogido de grilla |
| B6 | JS de grilla interactiva (un archivo vanilla) consumiendo `layout-data`/`layout-save` | tests de endpoints + check manual browser (mock) |
| B7 | BFF `farms/` + `layout/` con `login_required` + `poll_seconds` | tests de shape JSON + redirect sin sesión |
| B8 | BFF `live/`: fan-out paralelo, cache fresh/last-good, envelope con `stale` | tests: falla parcial → `available:false` sin 500; last-good → `stale:true`; TTL no re-consulta |
| B9 | Comando `manage.py load_demo` (La Vaquería: 13×2, 6 filas simples, 7 dobles, 5 inversores, TCUs desordenados) | test del comando + corre idempotente |
| F1 | Scaffold Vite + React + TS + R3F, proxy dev, canvas con suelo/cielo/luces | `npm run build` verde |
| F2 | Render del layout: filas, trackers 1P/2P, inversores, equipos fijos | build + visual pendiente (con `load_demo` + mock) |
| F3 | Controles: órbita default + modo vuelo (tecla F, WASD/QE, pointer lock) | build + visual pendiente |
| F4 | Live binding: polling react-query, ángulos con lerp, colores estado/disponibilidad | build + visual pendiente (`MOCK_FAIL` pinta gris) |
| F5 | Hover tooltips + etiquetas-todas (tecla L) | build + visual pendiente |
| F6 | HUD: tabs de granjas, resumen, chips de disponibilidad, leyenda | build + visual pendiente |
| I1 | Build prod servido por Django tras login (collectstatic + whitenoise) | `npm run build && collectstatic && DEBUG=0` smoke |
| I2 | README + `.env.example` + checklist E2E final | checklist completo con mock en verde |

## Fuera de alcance v1

- Acciones de control (POST `relay/set-status`) — visor de solo lectura.
- Históricos/gráficas (solo instantáneo actual).
- Modelos GLTF realistas (primitivas estilizadas; se pueden reemplazar después).

## Riesgos y mitigaciones

- **Formato exacto del header de auth desconocido** → header + template configurables por env; comando `check_upstream` valida todo el día que lleguen credenciales (spike de ~medio día).
- **Claves TCU son strings** (`"1"` vs `"07"`) → jamás `int()`; se guardan/comparan exactas; el admin prefiere seleccionarlas de las claves vivas antes que tipearlas.
- **Convención de signo/cero del ángulo** desconocida (¿+30° es este u oeste?) → constante `ANGLE_SIGN` única + verificación visual amanecer/atardecer contra datos reales.
- **Semántica del medidor** (supuesto: registro acumulado, `today_kwh = último − primero`) → se exponen los crudos first/last en el envelope para ajustar sin tocar la API.
- **`weather`/`quoia` exigen rangos datetime `-05:00`** con nombres de params distintos por endpoint → aislado en `datetimes.py` + métodos tipados del cliente.
- **Erratum `/monitoring` vs `/api/monitoring/`** → prefijo en un único lugar (`upstream/client.py`) con comentario; regla: cero literales de URL upstream fuera de ese módulo.
- **Scope creep del JS del admin** → regla dura: vanilla, un archivo, el servidor devuelve estado canónico tras cada save; inlines como escape.
- **LocMemCache es por proceso** → con N workers gunicorn, hasta N fetches por TTL; aceptable a esta escala (documentado upgrade a Redis si no).
- **Primer `/live/` sin cache puede tardar ~8 s** (upstream lento) → skeleton "cargando" por sección en el front.
- **Pointer lock** requiere gesto de usuario + contexto seguro (localhost/HTTPS ok); Esc sale silenciosamente → overlay explícito.
- **Catch-all del SPA** debe excluir `/static/`, `/admin/`, `/api/`; `index.html` se renderiza como template Django (seguro con salida de Vite — sin `{{`).
