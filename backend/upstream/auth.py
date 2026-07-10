"""
Estrategias de autenticación contra la API de monitoreo.

El esquema exacto se desconoce (¿"Bearer x"?, ¿"Token x"?, ¿header custom?),
así que el header y el formato son configurables por env:
  MONITORING_AUTH_HEADER   (default "Authorization")
  MONITORING_AUTH_TEMPLATE (default "Bearer {token}")

Si algún día se requiere login usuario/contraseña, agregar aquí una
`LoginSessionAuth` con el mismo contrato (`headers()`).
"""


class NoAuth:
    """Sin autenticación (o red interna)."""

    def headers(self) -> dict[str, str]:
        return {}


class StaticTokenAuth:
    """Token estático inyectado en un header configurable."""

    def __init__(self, header: str, template: str, token: str):
        self.header = header
        self.template = template
        self.token = token

    def headers(self) -> dict[str, str]:
        return {self.header: self.template.format(token=self.token)}
