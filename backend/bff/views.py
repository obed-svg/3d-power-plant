"""
BFF del visor 3D: endpoints JSON de solo lectura consumidos por el SPA.

Todo requiere sesión de Django (login_required). La configuración de escena
sale de la DB; los datos vivos (B8) se agregan del upstream sin persistirse.
"""

from django.conf import settings
from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.shortcuts import get_object_or_404

from farms.layout import serialize_layout
from farms.models import Farm

from .aggregator import live_snapshot


@login_required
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
    """Configuración estática de la escena (sin llamadas al upstream)."""
    farm = get_object_or_404(Farm, slug=slug, is_active=True)
    return JsonResponse(serialize_layout(farm))


@login_required
def farm_live(request, slug):
    """Datos vivos agregados por sección, con envelope de disponibilidad."""
    farm = get_object_or_404(Farm, slug=slug, is_active=True)
    mock_fail = None
    if settings.DEBUG and "mock_fail" in request.GET:
        # Solo DEBUG + mock: fuerza secciones caídas para probar la UX.
        mock_fail = [s.strip() for s in request.GET["mock_fail"].split(",") if s.strip()]
    return JsonResponse(live_snapshot(farm.upstream_project_id, mock_fail=mock_fail))
