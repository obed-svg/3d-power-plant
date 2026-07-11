#!/usr/bin/env python3
"""Hook PreToolUse: impide que Claude lea/toque los secretos de .env.

Bloquea:
- Read/Edit/Write/NotebookEdit sobre cualquier archivo .env (y variantes
  como .env.local, .env.production) — .env.example queda PERMITIDO.
- Grep apuntando directamente a un archivo .env.
- Comandos Bash que referencien un archivo .env o el nombre del token
  (MONITORING_API_TOKEN) — cubre cat/grep/sed, `manage.py shell` que
  imprima settings, etc.

El objetivo es que el valor del token jamás entre al contexto de Claude.
Salida: JSON con permissionDecision=deny (exit 0). Sin match → exit 0
silencioso y la herramienta procede.
"""

import json
import re
import sys

ALLOWED_SUFFIX = ".env.example"
SECRET_NAMES = ("MONITORING_API_TOKEN",)


def is_protected_path(path: str) -> bool:
    if not path:
        return False
    normalized = path.replace("\\", "/")
    if normalized.endswith(ALLOWED_SUFFIX):
        return False
    name = normalized.rsplit("/", 1)[-1]
    return name == ".env" or name.startswith(".env.")


def bash_mentions_secret(command: str) -> bool:
    for secret in SECRET_NAMES:
        if secret in command:
            return True
    # Quita las menciones permitidas y busca referencias a .env
    # (\b evita falsos positivos como os.environ o python-dotenv).
    cleaned = command.replace(ALLOWED_SUFFIX, "")
    return re.search(r"\.env\b", cleaned) is not None


def deny(reason: str) -> None:
    print(
        json.dumps(
            {
                "hookSpecificOutput": {
                    "hookEventName": "PreToolUse",
                    "permissionDecision": "deny",
                    "permissionDecisionReason": reason,
                }
            }
        )
    )
    sys.exit(0)


def main() -> None:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        sys.exit(0)

    tool = payload.get("tool_name", "")
    tool_input = payload.get("tool_input") or {}

    if tool in ("Read", "Edit", "Write", "NotebookEdit"):
        if is_protected_path(str(tool_input.get("file_path", ""))):
            deny(
                "Archivo .env protegido: contiene secretos (MONITORING_API_TOKEN). "
                "Usa backend/.env.example como referencia; el .env real lo edita "
                "el usuario manualmente."
            )
    elif tool == "Grep":
        if is_protected_path(str(tool_input.get("path", ""))):
            deny("Búsqueda directa sobre un archivo .env bloqueada: contiene secretos.")
    elif tool == "Bash":
        if bash_mentions_secret(str(tool_input.get("command", ""))):
            deny(
                "Comando bloqueado: referencia un archivo .env o el nombre del "
                "token. Los secretos no deben entrar al contexto de Claude. "
                "(.env.example sí está permitido.)"
            )

    sys.exit(0)


main()
