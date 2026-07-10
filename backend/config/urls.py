"""
Rutas del proyecto.

- /admin/  → Django admin (incluye el editor de layout de farms).
- /api/    → BFF del visor (bff.urls). OJO: este /api/ es NUESTRO; no
  confundir con la API de monitoreo upstream, que usa /monitoring/ y se
  consume solo desde upstream/client.py.
- catch-all → SPA del visor (tras login), excluyendo static/admin/api.
"""

from django.contrib import admin
from django.contrib.auth.decorators import login_required
from django.urls import include, path, re_path

from . import views

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("bff.urls")),
    re_path(
        r"^(?!static/|admin/|api/).*$",
        login_required(views.spa),
        name="spa",
    ),
]
