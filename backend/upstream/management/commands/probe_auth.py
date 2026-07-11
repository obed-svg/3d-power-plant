"""
Sondea esquemas de autenticación contra la API real cuando el esquema exacto
se desconoce (el 401 no dice si el problema es el header, el formato o el
token mismo).

SEGURIDAD: este comando usa el token internamente (igual que el cliente) pero
JAMÁS lo imprime — la salida es solo esquema + código HTTP + un fragmento del
body de error (con guarda por si el body ecoara el token).

Uso: ./manage.py probe_auth
"""

import requests
from django.conf import settings
from django.core.management.base import BaseCommand

from upstream.client import MONITORING_PREFIX

# (etiqueta, headers con {t} como placeholder del token)
SCHEMES = [
    ("Authorization: Bearer {t}", {"Authorization": "Bearer {t}"}),
    ("Authorization: Token {t}", {"Authorization": "Token {t}"}),
    ("Authorization: JWT {t}", {"Authorization": "JWT {t}"}),
    ("Authorization: {t} (crudo)", {"Authorization": "{t}"}),
    ("X-API-Key", {"X-API-Key": "{t}"}),
    ("Api-Key", {"Api-Key": "{t}"}),
    ("X-Api-Token", {"X-Api-Token": "{t}"}),
    ("token", {"token": "{t}"}),
    ("(sin autenticación)", {}),
]


class Command(BaseCommand):
    help = "Prueba esquemas de auth contra la API real; nunca imprime el token."

    def handle(self, *args, **options):
        token = settings.MONITORING_API_TOKEN
        if not token:
            self.stdout.write(self.style.ERROR("El token no está configurado en .env."))
            raise SystemExit(1)

        url = f"{settings.MONITORING_BASE_URL.rstrip('/')}{MONITORING_PREFIX}/project/"
        params = {"minifarms": 1, "menu": 1}
        self.stdout.write(f"Sondeando {url}\n")

        winners = []
        for label, template in SCHEMES:
            headers = {key: value.format(t=token) for key, value in template.items()}
            try:
                response = requests.get(url, params=params, headers=headers, timeout=(3.05, 8))
            except requests.RequestException as exc:
                self.stdout.write(self.style.ERROR(f"  ✗ {label}: {exc.__class__.__name__}"))
                continue

            body = response.text[:120].replace("\n", " ").strip()
            if token in body:
                body = "(body oculto: contiene el token)"
            if response.status_code == 200:
                winners.append(label)
                self.stdout.write(self.style.SUCCESS(f"  ✓ {label}: HTTP 200"))
            else:
                self.stdout.write(f"  ✗ {label}: HTTP {response.status_code} · {body}")

        if winners:
            self.stdout.write(self.style.SUCCESS(f"\nEsquema(s) que funcionan: {winners}"))
            self.stdout.write(
                "Ajusta MONITORING_AUTH_HEADER / MONITORING_AUTH_TEMPLATE en backend/.env acorde."
            )
        else:
            self.stdout.write(
                self.style.ERROR(
                    "\nNingún esquema funcionó. Posibles causas: token inválido/expirado, "
                    "o la API usa login (usuario/contraseña → JWT) en vez de token estático."
                )
            )
