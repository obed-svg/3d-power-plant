# ROADMAP — Visor 3D de Minigranjas Solares

Fuente de verdad del progreso del desarrollo por loops.
Diseño completo: [docs/plan.md](docs/plan.md) · Referencia de la API upstream: [docs/api-monitoring.md](docs/api-monitoring.md)

## Protocolo por iteración (loop)

1. Tomar la **primera tarea sin marcar** del backlog.
2. Implementarla. Si resulta muy grande, dividirla aquí mismo y completar la primera parte.
3. Correr su **verificación exacta**. Regla de oro: **ninguna iteración termina con el repo en rojo.**
4. Verde → marcar `[x]`, commit pequeño `tipo(scope): descripción [Tn]`, registrar en "Registro de iteraciones".
5. Continuar con la siguiente o programar la próxima iteración; backlog vacío → checklist E2E final (docs/plan.md § Verificación) y fin del loop.

La QA visual de las tareas F no bloquea el loop → anotar en "Revisión visual pendiente" para que el usuario la haga async.

## Decisiones clave (no re-derivar)

- Prefijo real de la API upstream: **`/monitoring/`** (la doc oficial dice `/api/monitoring/` — es un erratum). Vive solo en `backend/upstream/client.py`.
- Auth upstream: **token estático por env** (header y formato configurables — se desconoce si es `Bearer`, `Token` u otro).
- **DB solo para configuración de escena**; los datos de la API jamás se persisten (cache solo en RAM: fresh ~20 s + last-good ~1 h → estado "obsoleto").
- Visor protegido con **login de Django**; SPA servido por Django en prod (same-origin, sin CORS).
- Front: **React + R3F + drei**, Vite + TS, zustand + react-query. Backend: Django 5, SQLite, `requests`, whitenoise. TZ `America/Bogota`.
- Claves TCU son **strings exactas** (`"1"`, `"13"`) — jamás `int()`.
- Grilla: una **fila** = línea de trackers colineales; **posiciones** = slots a lo largo de la fila. `row`/`col` en base 1.

## Backlog

- [x] **T0 — Bootstrap**: `ROADMAP.md` (protocolo + backlog), `.gitignore`, `docs/plan.md`, `docs/api-monitoring.md`. _Verificación: commit limpio._
- [x] **B1 — Scaffold Django**: `backend/` con proyecto `config` + apps `farms`/`upstream`/`bff`; `requirements.txt` (Django>=5,<6, requests, whitenoise, python-dotenv, gunicorn); settings por env con dotenv (`DEBUG`, `SECRET_KEY`, `ALLOWED_HOSTS`, vars `MONITORING_*`, `BFF_CACHE_TTL`, `VIEWER_POLL_SECONDS`), `TIME_ZONE="America/Bogota"`, whitenoise, LocMemCache. _Verificación: `manage.py check` + boot de `runserver`._
- [x] **B2 — Modelos**: `Farm`/`Tracker`/`Inverter` según docs/plan.md § Modelo de datos (base 1; constraints: unique(farm,row,col), unique(farm,tcu_key) si no vacío, unique(farm,row) inversor, unique upstream ids, checks >=1) + migraciones + inlines básicos en admin. _Verificación: `manage.py test farms`._
- [x] **B3 — App upstream completa**: `client.py` (`MONITORING_PREFIX="/monitoring"` en un único lugar con comentario del erratum; `requests.Session`; métodos tipados `list_projects/tcu_status/inverters/weather/relay/quoia_history/shelter/project_detail`; `_get()` desempaqueta envelope `{success,results}` → `UpstreamError(source, detail)`); `auth.py` (`NoAuth`/`StaticTokenAuth` con `MONITORING_AUTH_HEADER` + `MONITORING_AUTH_TEMPLATE`); `datetimes.py` (formato `-05:00`, ventanas hoy-Bogotá y últimos-60-min); `mock.py` (fixtures: proyecto tipo La Vaquería, 20 TCUs "1".."20", 5 inversores; `actual` sigue curva solar de Bogotá ± ruido; 2 TCUs offline; jitter en potencias; `MONITORING_MOCK_FAIL=sección,sección`); `management/commands/check_upstream.py`. _Verificación: `manage.py test upstream` + `manage.py check_upstream --project-id 1` en mock imprime todo OK._
- [x] **B4 — Dropdown de proyectos**: `farms/forms.py` `FarmForm`: `upstream_project_id` como `TypedChoiceField` poblado de `list_projects()` (cache 300 s, timeout corto); si upstream falla → conserva campo numérico manual con help text; al guardar cachea `upstream_project_name`. _Verificación: tests (API ok / caída)._
- [x] **B5 — Layout backend**: `farms/layout.py` (serialización canónica + sync transaccional **por replace completo** — trackers/inversores son hojas, así que el replace evita los bugs del diff como el swap de TCUs contra el unique + validaciones: TCU duplicado, celdas fuera de rango, inversores duplicados, encoger grilla borra huérfanos) + vistas admin `layout-editor/` (template esqueleto con `json_script`), `layout-data/` (GET: layout + tcu_options/inverter_options con degradación `available:false`), `layout-save/` (POST JSON → responde estado canónico) vía `FarmAdmin.get_urls()`. _Verificación: tests sync: crear/mover/borrar, TCU duplicado → 400, encogido de grilla._
- [x] **B6 — JS de grilla**: `static/farms/admin/layout_editor.js` (+css), vanilla, un archivo: estado espejo del layout, `render()` de tabla, delegación de eventos; click celda alterna tracker; celda activa: select TCU (claves vivas decoradas online/offline, usadas deshabilitadas, escape a texto libre) + select 1P/2P/por-defecto; cabecera de fila: checkbox inversor + select upstream; inputs filas/posiciones regeneran preservando solapadas (confirm si borra); guardar → POST → re-render canónico. Botón "Configurar layout 3D" en el change form. _Verificación: tests de endpoints + check manual en browser con mock._
- [x] **B7 — BFF farms/layout**: `bff/views.py` `GET /api/farms/` (tabs + `poll_seconds`) y `GET /api/farms/<slug>/layout/` (config desde DB, sin upstream), ambos `login_required`. _Verificación: tests de shape JSON + redirect sin sesión._
- [x] **B8 — BFF live**: `bff/aggregator.py`: 6 fetchers (tcus/inverters/weather/relay/meter/shelter) con normalizadores; `ThreadPoolExecutor(6)`, timeout `(3.05, 8)`; cache dos niveles por `(project_id, sección)`: fresh `BFF_CACHE_TTL` (20 s) + last-good (1 h) → envelope `{available, stale, fetched_at, data, error}`; vista `GET /api/farms/<slug>/live/`; meter: `today_kwh = último − primero` exponiendo crudos first/last; weather/shelter: últimos 60 min → último punto por variable con unidad. _Verificación: tests: falla parcial → `available:false` sin 500; last-good → `stale:true`; TTL fresco no re-consulta._
- [x] **B9 — load_demo**: comando `manage.py load_demo`: crea/actualiza "La Vaquería" (13 filas × 2 posiciones; filas 1–6 solo posición 1, filas 7–13 dobles = 20 trackers; TCUs "1".."20" deliberadamente fuera de orden; 5 inversores en filas 2/5/8/11/13 mapeados a los ids del mock; default 2P con 2 trackers en 1P), idempotente. _Verificación: test del comando + doble corrida sin duplicados._
- [x] **F1 — Scaffold front**: `frontend/` Vite + React + TS; deps `three`, `@react-three/fiber`, `@react-three/drei`, `zustand`, `@tanstack/react-query`; `vite.config.ts` con proxy `/api` → :8000 y `base:'/static/'`; `<Canvas>` con Sky, luces, `Ground`. _Verificación: `npm run build` verde._
- [x] **F2 — Render layout**: `api/types.ts` + `client.ts` (espejo del BFF); `FarmScene` desde layout: filas en X, posiciones en Z, `Tracker` (2 piers + torque tube + slab 1P/2P), `InverterBox` en cabecera, `FixedEquipmentCluster` esquina (shelter, poste relay, gabinete medidor, mástil clima); constantes en `scene/constants.ts` (incl. `ANGLE_SIGN`). _Verificación: build + visual pendiente (con `load_demo` + mock)._
- [x] **F3 — Controles**: `ControlsSwitcher`: OrbitControls default; tecla **F** ↔ vuelo (`PointerLockControls` + hook `useWasd`: WASD/QE, Shift ×3, clamp y∈[1.7, 60] y límites XZ); overlay "Clic para continuar" al perder lock. _Verificación: build + visual pendiente._
- [ ] **F4 — Live binding**: `useLive` con `refetchInterval` de `poll_seconds`; mapas `tcu_key→dato` / `inverter_id→dato`; ángulo: target en ref + `THREE.MathUtils.damp` en `useFrame`; colores por estado (online normal, offline rojo/desaturado, sección caída gris + badge "Sin datos", stale normal con chip ámbar). _Verificación: build + visual pendiente (`MONITORING_MOCK_FAIL` pinta gris)._
- [ ] **F5 — Hover + etiquetas**: `onPointerOver/Out` → store + highlight emissive; tooltip div HTML del HUD posicionado por `pointermove` (datos vivos de la entidad); tecla **L** → etiquetas-todas con drei `<Html>` (card: n.º TCU, punto de estado, `actual`°). _Verificación: build + visual pendiente._
- [ ] **F6 — HUD**: `FarmTabs`, resumen (viento, TCUs online x/y, última actualización), `SourceChips` (verde / ámbar "obsoleto · hace N min" / rojo), `Legend`, toggles etiquetas y modo cámara; `strings.ts` en español. _Verificación: build + visual pendiente._
- [ ] **I1 — Prod**: build Vite → `STATICFILES_DIRS=[frontend/dist]`, whitenoise `CompressedStaticFilesStorage` (sin Manifest), `TEMPLATES.DIRS += [dist]`, catch-all `re_path(r"^(?!static/|admin/|api/).*$", login_required(TemplateView))`. _Verificación: `npm run build && collectstatic && DEBUG=0` smoke (login → SPA, `/api/farms/` ok, admin ok)._
- [ ] **I2 — Docs + E2E**: `README.md` (setup dev/prod, guía del wizard del admin, env), `.env.example`, checklist E2E completo (docs/plan.md § Verificación punto 2) corrido en mock. _Verificación: checklist en verde._
- [ ] **I3 — QA frontend con agentes**: agregar Playwright MCP (`claude mcp add playwright -- npx -y @playwright/mcp@latest`), levantar backend mock + visor, recorrer con browser: screenshots de la escena (¿renderiza? ¿20 trackers? ¿grises con MOCK_FAIL?), consola sin errores, hover/etiquetas/vuelo; luego `/code-review` multi-agente del branch. Cierra las "revisiones visuales pendientes". _Verificación: reporte de hallazgos + consola limpia._

## Revisión visual pendiente

- [ ] **B6 — Editor de layout en el admin**: con `MONITORING_MOCK=1`, crear una granja en `/admin/farms/farm/add/` (el dropdown debe listar los 2 proyectos mock), abrir "Configurar layout 3D" y probar: toggle de celdas, selects de TCU (claves usadas deshabilitadas, "✎ otra clave…"), 1P/2P, checkbox+select de inversor por fila, encoger grilla (confirm), guardar (✓ y errores 400).
- [ ] **F2 — Escena del layout**: `./manage.py load_demo` + `runserver` + `npm run dev` (login en :8000/admin primero) → en :5173 deben verse las 13 filas de La Vaquería (6 simples arriba, 7 dobles), 2 trackers más angostos (1P), 5 inversores en cabecera de filas 2/5/8/11/13 y el clúster fijo (shelter/relay/medidor/mástil) en la esquina.
- [ ] **F3 — Controles**: tecla F alterna órbita↔vuelo; en vuelo, overlay "clic para tomar el control", WASD + Q/E + Shift, Esc suelta el mouse y reaparece el overlay, límites de altura/XZ funcionan, F vuelve a órbita.

## Registro de iteraciones

- 2026-07-10 — T0 completada: bootstrap del repo (ROADMAP, .gitignore, docs).
- 2026-07-10 — B1 completada: scaffold Django (config + farms/upstream/bff, settings por env, whitenoise, TZ Bogotá, es-co). Verificado: check + boot + admin 200.
- 2026-07-10 — B2 completada: modelos Farm/Tracker/Inverter + constraints + inlines. Verificado: 15 tests OK.
- 2026-07-10 — B3 completada: app upstream (client /monitoring, auth por env, datetimes, mock con curva solar + 2 offline + 1 atascada, check_upstream). Verificado: 24 tests OK + check_upstream mock todo-OK + MOCK_FAIL exit 1.
- 2026-07-10 — B4 completada: FarmForm con dropdown de proyectos upstream (cache 5 min) y fallback manual; snapshot de nombre al guardar. Verificado: suite completa 46 tests OK.
- 2026-07-10 — B5 completada: layout.py (validación + sync por replace canónico, no diff — decisión documentada en el módulo) + vistas layout-editor/-data/-save + botón "Configurar layout 3D". Verificado: suite 66 tests OK.
- 2026-07-10 — B6 completada: layout_editor.js (grilla interactiva vanilla, selects vivos con degradación, CSRF, confirm al encoger, re-render canónico post-save) + CSS. Verificado: node --check, findstatic, suite 66 OK, smoke editor/data/save 200 con 20 claves TCU. QA visual pendiente (ver sección).
- 2026-07-10 — B7 completada: BFF /api/farms/ (activas + poll_seconds) y /api/farms/<slug>/layout/ (reusa serialize_layout), login_required. Verificado: suite 73 tests OK.
- 2026-07-10 — B8 completada: aggregator.py (fan-out 6 secciones, cache fresh/last-good, envelope con stale, nunca 500) + /api/farms/<slug>/live/ + ?mock_fail= en DEBUG sin contaminar cache. Verificado: suite 85 tests OK.
- 2026-07-10 — B9 completada: load_demo (La Vaquería 13×2 como el plano, TCUs 1..20 desordenadas incl. offline/atascada del mock, 5 inversores, 2×1P; idempotente vía sync_layout). Verificado: suite 91 OK + doble corrida. BACKEND COMPLETO.
- 2026-07-10 — F1 completada: scaffold Vite+React19+TS+R3F9 (three 0.185, drei 10, zustand, react-query 5), proxy /api, base /static/, canvas con Sky/luces/sombras/Ground + órbita provisional. Verificado: npm run build verde.
- 2026-07-10 — F2 completada: types/client/queries (espejo BFF, AuthRequiredError), uiStore, layoutMath (filas en X, posiciones en Z, cabecera, clúster fijo), TrackerMesh (piers+tubo+slab 1P/2P), InverterBox, FixedEquipment (shelter/relay/medidor/mástil), FarmScene, App con overlays (login/sin granjas/error). Verificado: build verde. QA visual pendiente.
- 2026-07-10 — F3 completada: ControlsSwitcher (órbita ↔ FlyRig con PointerLockControls), usePressedKeys, movimiento WASD/QE con suavizado exponencial, Shift ×3, clamps de altura/XZ, tecla F global, overlay pointer-events:none "clic para tomar el control", hint de controles. Verificado: build verde. QA visual pendiente.
