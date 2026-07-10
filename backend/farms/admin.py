from django.contrib import admin

from .forms import FarmForm
from .models import Farm, Inverter, Tracker


class TrackerInline(admin.TabularInline):
    """Plan B de edición — la vía principal será el editor de layout (B5/B6)."""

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
