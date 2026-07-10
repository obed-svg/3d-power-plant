"""
Rutas del proyecto.

- /admin/  → Django admin (incluye el editor de layout de farms).
- /api/    → BFF del visor (bff.urls). OJO: este /api/ es NUESTRO; no
  confundir con la API de monitoreo upstream, que usa /monitoring/ y se
  consume solo desde upstream/client.py.
- I1 agrega el catch-all del SPA (excluyendo static/admin/api).
"""

from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("bff.urls")),
]
