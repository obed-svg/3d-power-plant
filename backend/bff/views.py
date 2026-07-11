"""
BFF del visor 3D: endpoints JSON consumidos por el SPA.

Todo requiere sesión de Django (login_required). La configuración de escena
sale de la DB; los datos vivos (B8) se agregan del upstream sin persistirse.
El editor de layout del visor escribe vía POST /farms/<slug>/layout/ (con
CSRF estándar de Django — la cookie la siembra farms_list).
"""

import json

from django.conf import settings
from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.views.decorators.csrf import ensure_csrf_cookie

from farms.layout import (
    LayoutValidationError,
    serialize_layout,
    sync_layout,
    upstream_layout_options,
)
from farms.models import Farm

from .aggregator import live_snapshot


@login_required
@ensure_csrf_cookie  # siembra csrftoken para que el SPA pueda hacer POST
def farms_list(request):
    """Granjas activas para las pestañas del visor + cadencia de polling."""
    farms = [
        {
            "id": farm.pk,
            "slug": farm.slug,
            "name": farm.name,
            "upstream_project_id": farm.upstream_project_id,
            "display_order": farm.display_order,
        }
        for farm in Farm.objects.filter(is_active=True)
    ]
    return JsonResponse({"farms": farms, "poll_seconds": settings.VIEWER_POLL_SECONDS})


@login_required
def farm_layout(request, slug):
    """GET: configuración estática de la escena (sin llamadas al upstream).

    POST: guarda el layout completo desde el editor del visor (replace
    canónico vía sync_layout, mismo contrato que layout_save del admin).
    """
    farm = get_object_or_404(Farm, slug=slug, is_active=True)
    if request.method == "POST":
        try:
            payload = json.loads(request.body or b"{}")
        except ValueError:
            return JsonResponse({"ok": False, "errors": ["JSON inválido."]}, status=400)
        try:
            layout = sync_layout(farm, payload)
        except LayoutValidationError as exc:
            return JsonResponse({"ok": False, "errors": exc.errors}, status=400)
        return JsonResponse({"ok": True, "layout": layout})
    return JsonResponse(serialize_layout(farm))


@login_required
def farm_layout_options(request, slug):
    """Opciones vivas del upstream (TCUs e inversores) para el editor.

    Degrada con available:false si el upstream falla — jamás responde 500.
    """
    farm = get_object_or_404(Farm, slug=slug, is_active=True)
    return JsonResponse(upstream_layout_options(farm.upstream_project_id))


@login_required
def farm_live(request, slug):
    """Datos vivos agregados por sección, con envelope de disponibilidad."""
    farm = get_object_or_404(Farm, slug=slug, is_active=True)
    mock_fail = None
    if settings.DEBUG and "mock_fail" in request.GET:
        # Solo DEBUG + mock: fuerza secciones caídas para probar la UX.
        mock_fail = [s.strip() for s in request.GET["mock_fail"].split(",") if s.strip()]
    return JsonResponse(live_snapshot(farm.upstream_project_id, mock_fail=mock_fail))
