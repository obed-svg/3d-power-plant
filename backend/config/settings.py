"""
Django settings for the 3D minifarm viewer.

Toda la configuración variable viene de variables de entorno (archivo .env
en backend/, cargado con python-dotenv). Ver .env.example.
"""

from pathlib import Path

from dotenv import load_dotenv

import os

BASE_DIR = Path(__file__).resolve().parent.parent

# Build del SPA (Vite). Si no existe (repo recién clonado), el backend
# funciona igual: la ruta / muestra instrucciones y el dev usa Vite :5173.
FRONTEND_DIST = BASE_DIR.parent / "frontend" / "dist"

load_dotenv(BASE_DIR / ".env")


def env_bool(name: str, default: bool = False) -> bool:
    return os.environ.get(name, str(int(default))).strip().lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str = "") -> list[str]:
    raw = os.environ.get(name, default)
    return [item.strip() for item in raw.split(",") if item.strip()]


# --- Seguridad -------------------------------------------------------------

SECRET_KEY = os.environ.get(
    "DJANGO_SECRET_KEY",
    "django-insecure-dev-only-change-me",  # solo para desarrollo local
)

DEBUG = env_bool("DJANGO_DEBUG", default=True)

ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")

# Orígenes confiables para el chequeo de Origin del CSRF (Django 4+). En dev el
# SPA corre en el dev server de Vite (:5173) y proxea /api hacia :8000: el
# browser manda Origin: http://localhost:5173, que no coincide con el Host y
# Django lo rechazaría con 403 "Origin checking failed".
CSRF_TRUSTED_ORIGINS = env_list(
    "CSRF_TRUSTED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173" if DEBUG else "",
)

# --- Apps / middleware ------------------------------------------------------

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "whitenoise.runserver_nostatic",
    "django.contrib.staticfiles",
    # Apps del proyecto
    "farms",
    "upstream",
    "bff",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        # frontend/dist: el index.html del build se sirve como template.
        "DIRS": [FRONTEND_DIST] if FRONTEND_DIST.exists() else [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

# --- Base de datos ----------------------------------------------------------
# Solo guarda configuración de escena (granjas, trackers, inversores).
# Los datos de la API de monitoreo NUNCA se persisten (ver docs/plan.md).

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "db.sqlite3",
    }
}

# --- Cache (RAM, por proceso) -----------------------------------------------
# Usado por el BFF: nivel fresh (BFF_CACHE_TTL) + last-good. No persiste.

CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
    }
}

# --- Auth -------------------------------------------------------------------

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LOGIN_URL = "/admin/login/"

# --- i18n / tz ---------------------------------------------------------------

LANGUAGE_CODE = "es-co"

TIME_ZONE = "America/Bogota"

USE_I18N = True

USE_TZ = True

# --- Estáticos ----------------------------------------------------------------

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# Assets del build de Vite (base '/static/') entran al pipeline de estáticos.
STATICFILES_DIRS = [FRONTEND_DIST] if FRONTEND_DIST.exists() else []

STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    # Compressed SIN Manifest: Vite ya hashea los nombres de archivo.
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedStaticFilesStorage"},
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# --- API de monitoreo (upstream) ----------------------------------------------
# El prefijo /monitoring/ NO se configura aquí: vive en upstream/client.py.

MONITORING_BASE_URL = os.environ.get("MONITORING_BASE_URL", "")
MONITORING_API_TOKEN = os.environ.get("MONITORING_API_TOKEN", "")
# Header y formato configurables porque se desconoce el esquema exacto
# (¿"Bearer x"?, ¿"Token x"?, ¿header custom?).
MONITORING_AUTH_HEADER = os.environ.get("MONITORING_AUTH_HEADER", "Authorization")
MONITORING_AUTH_TEMPLATE = os.environ.get("MONITORING_AUTH_TEMPLATE", "Bearer {token}")
# Modo mock: datos simulados realistas, sin credenciales.
MONITORING_MOCK = env_bool("MONITORING_MOCK", default=False)
# Secciones que el mock simula caídas, ej. "relay,shelter".
MONITORING_MOCK_FAIL = env_list("MONITORING_MOCK_FAIL")
# Timeouts del cliente HTTP (connect, read) en segundos.
MONITORING_TIMEOUT_CONNECT = float(os.environ.get("MONITORING_TIMEOUT_CONNECT", "3.05"))
MONITORING_TIMEOUT_READ = float(os.environ.get("MONITORING_TIMEOUT_READ", "8"))
# Lectura para refrescos EN SEGUNDO PLANO (tcu_status puede tardar >20 s
# cuando la API espera TCUs offline; el request del visor nunca espera esto).
MONITORING_TIMEOUT_READ_BG = float(os.environ.get("MONITORING_TIMEOUT_READ_BG", "45"))
# Páneles por tracker para sync_farms --estimate. Medido contra granjas
# reales: La Paz Verso 2308/21=109.9, Paso Norte 2196/20=109.8.
MONITORING_PANELS_PER_TRACKER = float(os.environ.get("MONITORING_PANELS_PER_TRACKER", "110"))

# --- Integración con Solarview (iframe) ------------------------------------------
# Orígenes autorizados a incrustar el visor en un <iframe>, separados por coma
# (ej. "https://solarview.solenium.co"). Vacío = no se permite framing (default
# seguro). Con subdominios del MISMO dominio registrable (p. ej. ambos bajo
# solenium.co) las cookies SameSite=Lax funcionan en el iframe sin más cambios;
# EMBED_CROSS_SITE=1 solo hace falta si el anfitrión es otro dominio (exige
# HTTPS: marca las cookies Secure + SameSite=None).

EMBED_FRAME_ANCESTORS = env_list("EMBED_FRAME_ANCESTORS")

if env_bool("EMBED_CROSS_SITE", default=False):
    SESSION_COOKIE_SAMESITE = "None"
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SAMESITE = "None"
    CSRF_COOKIE_SECURE = True

# --- BFF / visor ----------------------------------------------------------------

# TTL del cache fresh por sección (segundos).
BFF_CACHE_TTL = int(os.environ.get("BFF_CACHE_TTL", "20"))
# TTL del last-good (segundos) para el estado "obsoleto".
BFF_LAST_GOOD_TTL = int(os.environ.get("BFF_LAST_GOOD_TTL", "3600"))
# Cadencia de polling que el front debe usar (se entrega en /api/farms/).
VIEWER_POLL_SECONDS = int(os.environ.get("VIEWER_POLL_SECONDS", "30"))
