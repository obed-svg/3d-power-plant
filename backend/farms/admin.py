import json

from django.contrib import admin
from django.http import HttpResponseNotAllowed, JsonResponse
from django.shortcuts import get_object_or_404, render
from django.urls import path, reverse

from upstream.client import get_client
from upstream.exceptions import UpstreamError

from .forms import FarmForm
from .layout import LayoutValidationError, serialize_layout, sync_layout
from .models import Farm, Inverter, Tracker


class TrackerInline(admin.TabularInline):
    """Plan B de edición — la vía principal es el editor de layout."""

    model = Tracker
    extra = 0
    fields = ("row", "col", "tcu_key", "panel_type")
    classes = ("collapse",)


class InverterInline(admin.TabularInline):
    model = Inverter
    extra = 0
    fields = ("row", "upstream_inverter_id", "name")
    classes = ("collapse",)


@admin.register(Farm)
class FarmAdmin(admin.ModelAdmin):
    form = FarmForm
    change_form_template = "admin/farms/farm/change_form.html"
    readonly_fields = ("upstream_project_name",)
    list_display = (
        "name",
        "slug",
        "upstream_project_id",
        "rows",
        "cols",
        "default_panel_type",
        "display_order",
        "is_active",
    )
    list_editable = ("display_order", "is_active")
    search_fields = ("name", "slug", "upstream_project_name")
    prepopulated_fields = {"slug": ("name",)}
    inlines = [TrackerInline, InverterInline]

    # --- Editor de layout (wizard pasos 3-6) --------------------------------

    def get_urls(self):
        custom = [
            path(
                "<int:farm_id>/layout-editor/",
                self.admin_site.admin_view(self.layout_editor_view),
                name="farms_farm_layout_editor",
            ),
            path(
                "<int:farm_id>/layout-data/",
                self.admin_site.admin_view(self.layout_data_view),
                name="farms_farm_layout_data",
            ),
            path(
                "<int:farm_id>/layout-save/",
                self.admin_site.admin_view(self.layout_save_view),
                name="farms_farm_layout_save",
            ),
        ]
        return custom + super().get_urls()

    def layout_editor_view(self, request, farm_id):
        farm = get_object_or_404(Farm, pk=farm_id)
        context = {
            **self.admin_site.each_context(request),
            "title": f"Configurar layout 3D — {farm.name}",
            "opts": self.model._meta,
            "original": farm,
            "farm": farm,
            "layout": serialize_layout(farm),
            "data_url": reverse("admin:farms_farm_layout_data", args=[farm.pk]),
            "save_url": reverse("admin:farms_farm_layout_save", args=[farm.pk]),
        }
        return render(request, "admin/farms/farm/layout_editor.html", context)

    def layout_data_view(self, request, farm_id):
        """Layout canónico + opciones vivas (TCUs e inversores) del upstream.

        Si el upstream falla, cada bloque degrada a available:false y el
        editor cae a inputs de texto libre — nunca se rompe.
        """
        farm = get_object_or_404(Farm, pk=farm_id)
        client = get_client()

        try:
            status = client.tcu_status(farm.upstream_project_id)
            keys = [
                {"key": key, "status": value.get("status", "")}
                for key, value in sorted(
                    status.get("tcus", {}).items(), key=lambda kv: (len(kv[0]), kv[0])
                )
            ]
            tcu_options = {"available": True, "keys": keys, "error": None}
        except UpstreamError as exc:
            tcu_options = {"available": False, "keys": [], "error": exc.detail}

        try:
            items = client.inverters(farm.upstream_project_id)
            inverter_options = {
                "available": True,
                "items": [
                    {"id": item["id"], "dev_name": item.get("dev_name", "")} for item in items
                ],
                "error": None,
            }
        except UpstreamError as exc:
            inverter_options = {"available": False, "items": [], "error": exc.detail}

        return JsonResponse(
            {
                "layout": serialize_layout(farm),
                "tcu_options": tcu_options,
                "inverter_options": inverter_options,
            }
        )

    def layout_save_view(self, request, farm_id):
        if request.method != "POST":
            return HttpResponseNotAllowed(["POST"])
        farm = get_object_or_404(Farm, pk=farm_id)
        try:
            payload = json.loads(request.body or b"{}")
        except ValueError:
            return JsonResponse({"ok": False, "errors": ["JSON inválido."]}, status=400)
        try:
            layout = sync_layout(farm, payload)
        except LayoutValidationError as exc:
            return JsonResponse({"ok": False, "errors": exc.errors}, status=400)
        return JsonResponse({"ok": True, "layout": layout})
