class UpstreamError(Exception):
    """Fallo consultando la API de monitoreo.

    `source` identifica la sección/endpoint (ej. "tcus", "relay") para que el
    BFF pueda reportar disponibilidad por sección sin tumbar el resto.
    """

    def __init__(self, source: str, detail: str):
        self.source = source
        self.detail = detail
        super().__init__(f"{source}: {detail}")
