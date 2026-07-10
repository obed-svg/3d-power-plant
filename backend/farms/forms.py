"""
Formulario del admin para Farm.

`upstream_project_id` se convierte en un dropdown poblado desde la API de
monitoreo (`/monitoring/project/?minifarms=1&menu=1`). Si la API no responde,
el campo queda como entrada numérica manual (degradación elegante) — el admin
nunca se rompe por culpa del upstream.
"""

from django import forms
from django.core.cache import cache

from upstream.client import get_client
from upstream.exceptions import UpstreamError

from .models import Farm

PROJECTS_CACHE_KEY = "admin:upstream_projects"
PROJECTS_CACHE_TTL = 300  # 5 min: el listado de proyectos casi no cambia

FALLBACK_HELP = (
    "API de monitoreo no disponible en este momento; "
    "ingrese el ID del proyecto manualmente."
)


def fetch_projects() -> list[dict] | None:
    """Proyectos upstream [{id, name}] con cache corto; None si upstream falla."""
    projects = cache.get(PROJECTS_CACHE_KEY)
    if projects is not None:
        return projects
    try:
        projects = get_client().list_projects()
    except UpstreamError:
        return None
    cache.set(PROJECTS_CACHE_KEY, projects, PROJECTS_CACHE_TTL)
    return projects


class FarmForm(forms.ModelForm):
    class Meta:
        model = Farm
        # upstream_project_name no se edita: se cachea solo al guardar.
        fields = [
            "name",
            "slug",
            "upstream_project_id",
            "rows",
            "cols",
            "default_panel_type",
            "display_order",
            "is_active",
        ]

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        projects = fetch_projects()
        if projects is None:
            # Fallback: campo numérico manual con aviso.
            self._project_names: dict[int, str] = {}
            self.fields["upstream_project_id"].help_text = FALLBACK_HELP
            return

        self._project_names = {int(p["id"]): str(p.get("name", "")) for p in projects}
        choices = [
            (pid, f"{pid} — {name}") for pid, name in sorted(self._project_names.items())
        ]
        # Granja existente enlazada a un proyecto que ya no aparece en el
        # listado: se conserva como opción para no romper la edición.
        current = self.instance.upstream_project_id if self.instance.pk else None
        if current is not None and current not in self._project_names:
            choices.insert(0, (current, f"{current} — (actual, no listado en la API)"))

        self.fields["upstream_project_id"] = forms.TypedChoiceField(
            coerce=int,
            choices=choices,
            label=self.fields["upstream_project_id"].label,
            help_text="Proyecto de la API de monitoreo al que se enlaza esta granja.",
        )

    def save(self, commit=True):
        farm = super().save(commit=False)
        # Snapshot del nombre del proyecto elegido (si lo conocemos).
        name = self._project_names.get(farm.upstream_project_id)
        if name:
            farm.upstream_project_name = name
        if commit:
            farm.save()
        return farm
