from django.conf import settings
from django.http import HttpResponse
from django.shortcuts import render
from django.template.exceptions import TemplateDoesNotExist


def _allow_embedding(response):
    """Permite incrustar el visor en iframes de los orígenes configurados
    (EMBED_FRAME_ANCESTORS) — p. ej. Solarview. Sin config, framing negado."""
    if settings.EMBED_FRAME_ANCESTORS:
        ancestors = " ".join(settings.EMBED_FRAME_ANCESTORS)
        response["Content-Security-Policy"] = f"frame-ancestors 'self' {ancestors}"
        response.xframe_options_exempt = True
    return response

NO_BUILD_MESSAGE = """<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>Visor 3D</title></head>
<body style="font-family: system-ui; max-width: 40rem; margin: 4rem auto;">
<h1>Frontend no compilado</h1>
<p>El build del visor no existe todavía. Opciones:</p>
<ul>
  <li><strong>Producción:</strong> <code>cd frontend && npm ci && npm run build</code>,
      luego <code>./manage.py collectstatic</code> y recarga.</li>
  <li><strong>Desarrollo:</strong> usa el dev server de Vite:
      <code>cd frontend && npm run dev</code> → <a href="http://localhost:5173">localhost:5173</a>.</li>
</ul>
</body></html>"""


def spa(request):
    """Index del SPA compilado; si no hay build, instrucciones en vez de 500."""
    try:
        return _allow_embedding(render(request, "index.html"))
    except TemplateDoesNotExist:
        return HttpResponse(NO_BUILD_MESSAGE, status=501)
