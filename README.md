# Visor 3D de Minigranjas Solares

Representación 3D tipo SCADA de minigranjas fotovoltaicas con trackers de eje
único. La escena muestra **datos en vivo** de la API de monitoreo (ángulos de
TCU, inversores, clima, reconectador, medidor frontera y shelter) con
degradación elegante cuando una sección de datos no está disponible. La
geometría de cada granja (grilla de filas × posiciones, claves TCU, paneles
1P/2P, inversores) se configura desde el **admin de Django**.

- Navegación libre: órbita + **modo vuelo** estilo videojuego (tecla `F`, WASD).
- Hover sobre cualquier equipo → tooltip con sus datos en vivo.
- Tecla `L` → etiquetas de todas las TCUs a la vez (número, estado, ángulos).
- Chips de disponibilidad por fuente: verde OK · ámbar "obsoleto · hace N min" · rojo caído.

## Arquitectura

```
SPA React (R3F/three)  ──/api/──►  Django (config + farms + upstream + bff)  ──/monitoring/──►  API de monitoreo
        ▲ polling ~30 s                    │ admin: wizard de layout
        └── servido por Django (build)     └── cache RAM fresh/last-good (nunca DB)
```

- **`farms`**: modelos de configuración de escena (`Farm`, `Tracker`, `Inverter`) + wizard de layout en el admin.
- **`upstream`**: único módulo que habla con la API de monitoreo. **El prefijo real es `/monitoring/`** (la documentación oficial dice `/api/monitoring/` — es un erratum) y vive solo en `upstream/client.py`. Incluye **modo mock** completo.
- **`bff`**: agregación para el visor. Cada sección viaja con envelope `{available, stale, fetched_at, data, error}`; una fuente caída jamás tumba el resto.
- **Persistencia**: la DB (SQLite) guarda **solo configuración**. Los datos de la API nunca se persisten — cache en RAM de dos niveles (fresh ~20 s + last-good ~1 h para el estado "obsoleto").

## Requisitos

- Python 3.12+
- Node 20+

## Desarrollo rápido (modo mock, sin credenciales)

```bash
# Backend
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env                     # MONITORING_MOCK=1 por defecto
.venv/bin/python manage.py migrate
.venv/bin/python manage.py createsuperuser
.venv/bin/python manage.py load_demo    # granja demo "La Vaquería" (20 trackers)
.venv/bin/python manage.py runserver    # :8000

# Frontend (otra terminal)
cd frontend
npm install
npm run dev                             # :5173 con proxy /api → :8000
```

1. Inicia sesión en `http://localhost:8000/admin/` (el admin y el login viven
   en el **backend**; el proxy de Vite solo cubre `/api`). Usa siempre el
   hostname `localhost` en ambos puertos — la cookie de sesión se comparte
   entre puertos del mismo hostname, no entre `localhost` y `127.0.0.1`.
2. Abre `http://localhost:5173/` → La Vaquería en 3D con datos simulados:
   paneles siguiendo la curva solar de Bogotá, TCUs `7`/`16` offline y la `3`
   atascada a −90°.

Para simular fuentes caídas: `MONITORING_MOCK_FAIL=relay,shelter` en `.env`
(o `/api/farms/<slug>/live/?mock_fail=relay` con `DEBUG=1`).

## Configurar una granja (wizard del admin)

En `/admin/farms/farm/`:

1. **Crear granja**: el campo *proyecto en la API* es un dropdown con los
   proyectos minigranja reales (si la API no responde, entrada manual).
2. Define **filas** y **posiciones por fila** (una *fila* es una línea de
   trackers colineales; las posiciones son los slots a lo largo de ella).
3. Abre **"Configurar layout 3D"**: click en cada celda para poner/quitar
   tracker (los huecos quedan vacíos en el 3D).
4. Marca en qué filas hay **inversor** y enlázalo al inversor real de la API.
5. Asigna la **clave TCU** de cada tracker (select con las claves en vivo;
   pueden ir en cualquier orden, como en campo).
6. Elige **1P/2P** por tracker (o hereda el default de la granja). Guardar.

El medidor, la estación meteorológica, el reconectador y el shelter se ubican
automáticamente en una esquina fija: son representación, no plano a escala.

## Conectar la API real

En `backend/.env`:

```bash
MONITORING_MOCK=0
MONITORING_BASE_URL=https://tu-api.example.com   # SIN /monitoring; el cliente lo agrega
MONITORING_API_TOKEN=xxxxx
MONITORING_AUTH_HEADER=Authorization             # o el header que use la API
MONITORING_AUTH_TEMPLATE=Bearer {token}          # o "Token {token}", etc.
```

Valida todo de un tiro:

```bash
.venv/bin/python manage.py check_upstream --project-id <id>
```

### Dar de alta todas las granjas desde la API

Con las credenciales puestas, la base de datos aún está vacía (o solo tiene la
demo `La Vaquería`, que es el proyecto `1` y **no existe en la API real** — por
eso muestra "Sin datos de TCUs"). El visor solo lista las granjas que hay en la
DB, así que el paso obligatorio en cada PC nuevo es sincronizarlas:

```bash
.venv/bin/python manage.py sync_farms --estimate --assign-keys
```

Esto crea **una granja por cada proyecto minigranja de la API** con un layout
por defecto (2 posiciones por fila, inversores equiespaciados) que luego se
afina en el editor del visor o en `/admin/farms/farm/`. Es idempotente y no
destructivo:

- Las granjas que **ya existen** (mismo `upstream_project_id`) **no se tocan**:
  tu configuración manual es sagrada.
- `--estimate`: para proyectos cuyo `tcu_status` no responde (comunicaciones
  caídas en campo), estima la cantidad de trackers desde `panel_quantity`
  (~110 páneles/tracker) y crea la granja con trackers **sin clave TCU**
  (grises en el visor hasta que vuelvan los datos).
- `--assign-keys`: a las granjas creadas con `--estimate` cuyos trackers siguen
  todos sin clave, si `tcu_status` ya responde y la cantidad coincide, les
  asigna las claves TCU en orden natural. Solo rellena vacíos; jamás
  sobreescribe.

Vuelve a correrlo cuando quieras: da de alta proyectos nuevos y termina de
asignar claves a las estimadas a medida que la API las va reportando.

```bash
.venv/bin/python manage.py sync_farms --assign-keys   # solo rellenar claves
```

Los proyectos sin TCUs (p. ej. HTTP 404) se reportan y se omiten — no son un
fallo del comando. Después de sincronizar, **recarga el front** (`F5`): el
selector de granjas ya mostrará todos los proyectos.

## Producción (un solo despliegue Django)

```bash
cd frontend && npm ci && npm run build
cd ../backend
.venv/bin/python manage.py collectstatic --noinput
DJANGO_DEBUG=0 .venv/bin/gunicorn config.wsgi -w 3 -b 0.0.0.0:8000
```

Whitenoise sirve el SPA compilado y sus assets; el visor exige login de
Django (mismos usuarios del admin). Same-origin → sin CORS.

## Variables de entorno

| Variable | Default | Descripción |
|---|---|---|
| `DJANGO_SECRET_KEY` | (dev) | Clave de Django — cambiar en prod |
| `DJANGO_DEBUG` | `1` | `0` en producción |
| `DJANGO_ALLOWED_HOSTS` | `localhost,127.0.0.1` | Hosts separados por coma |
| `MONITORING_BASE_URL` | — | Base de la API (sin `/monitoring`) |
| `MONITORING_API_TOKEN` | — | Token estático |
| `MONITORING_AUTH_HEADER` | `Authorization` | Header del token |
| `MONITORING_AUTH_TEMPLATE` | `Bearer {token}` | Formato del valor |
| `MONITORING_MOCK` | `0` | `1` = datos simulados |
| `MONITORING_MOCK_FAIL` | — | Secciones caídas en mock (`relay,shelter`) |
| `MONITORING_TIMEOUT_CONNECT/READ` | `3.05`/`8` | Timeouts HTTP (s) |
| `BFF_CACHE_TTL` | `20` | Cache fresh por sección (s) |
| `BFF_LAST_GOOD_TTL` | `3600` | Retención del último dato bueno (s) |
| `VIEWER_POLL_SECONDS` | `30` | Cadencia de polling del visor |

## Tests

```bash
cd backend && .venv/bin/python manage.py test   # suite completa
cd frontend && npm run build                    # typecheck + build
```

## Atajos del visor

| Tecla | Acción |
|---|---|
| Arrastrar / rueda | Orbitar / zoom |
| `F` | Modo vuelo ↔ órbita |
| `WASD` + `Q`/`E` | Moverse / bajar / subir (en vuelo) |
| `Shift` | Vuelo rápido |
| `Esc` | Soltar el mouse (vuelo) |
| `L` | Etiquetas de todas las TCUs |

## Integración con Solarview

El visor está listo para colgarse de Solarview sin tocar su repositorio más
que con un link o un iframe (una línea para su equipo):

**Deep-links** — abrir una granja directo, usando el mismo id de proyecto que
Solarview usa en sus URLs (`/minigranjas/175` → `?project=175`):

```
https://<visor>/?project=175          # por id de proyecto upstream
https://<visor>/?farm=paso-norte      # o por slug
```

**Modo embed** — `&embed=1` oculta título y pestañas (la plataforma anfitriona
ya da ese contexto), ideal para una pestaña "Visor 3D" con iframe:

```html
<iframe src="https://<visor>/?project=175&embed=1"
        style="width:100%; height:70vh; border:0" allow="pointer-lock"></iframe>
```

Requisitos del lado del visor (env):

- `EMBED_FRAME_ANCESTORS=https://solarview.solenium.co` — autoriza el framing
  (sin esto, negado por defecto).
- Si el visor vive bajo `*.solenium.co`, las cookies de sesión funcionan en el
  iframe tal cual (same-site). Solo con un dominio distinto: `EMBED_CROSS_SITE=1`
  (exige HTTPS).
- El usuario necesita sesión en el visor (login de Django); con login delegado
  a Solarverso (pendiente de su endpoint), la experiencia queda unificada.

## Desarrollo por loops

El proyecto se construyó de forma iterativa con `/loop` de Claude Code:
[`ROADMAP.md`](ROADMAP.md) es la fuente de verdad del backlog/progreso y
define el protocolo por iteración. Diseño completo en
[`docs/plan.md`](docs/plan.md) · referencia de la API en
[`docs/api-monitoring.md`](docs/api-monitoring.md).
