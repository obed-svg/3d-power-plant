from django.http import HttpResponse
from django.shortcuts import render
from django.template.exceptions import TemplateDoesNotExist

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
        return render(request, "index.html")
    except TemplateDoesNotExist:
        return HttpResponse(NO_BUILD_MESSAGE, status=501)
