"""
Modelos de configuración de escena. SOLO configuración: los datos vivos de la
API de monitoreo nunca se persisten (ver docs/plan.md § Persistencia).

Semántica de grilla: una "fila" es una línea de trackers colineales (extremo
con extremo); las "posiciones" (columnas) son los slots a lo largo de la fila.
`row`/`col` en base 1, como los piensan los operadores ("Fila 1..13").
"""

from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q

PANEL_TYPE_CHOICES = [
    ("1P", "1P"),
    ("2P", "2P"),
]

# Para trackers: "" hereda el default de la granja.
PANEL_TYPE_TRACKER_CHOICES = [("", "Por defecto de la granja")] + PANEL_TYPE_CHOICES


class Farm(models.Model):
    """Una minigranja configurada para el visor 3D."""

    name = models.CharField("nombre", max_length=120)
    slug = models.SlugField("slug", unique=True)
    upstream_project_id = models.PositiveIntegerField(
        "proyecto en la API",
        unique=True,
        help_text="ID del proyecto en la API de monitoreo (enlaza los datos vivos).",
    )
    upstream_project_name = models.CharField(
        "nombre del proyecto (API)", max_length=200, blank=True, default=""
    )
    rows = models.PositiveSmallIntegerField("filas", default=1)
    cols = models.PositiveSmallIntegerField("posiciones por fila", default=1)
    default_panel_type = models.CharField(
        "tipo de panel por defecto", max_length=2, choices=PANEL_TYPE_CHOICES, default="2P"
    )
    display_order = models.PositiveSmallIntegerField("orden de pestaña", default=0)
    is_active = models.BooleanField("activa", default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "minigranja"
        ordering = ["display_order", "name"]
        constraints = [
            models.CheckConstraint(
                check=Q(rows__gte=1) & Q(cols__gte=1), name="farm_grid_min_1"
            ),
        ]

    def __str__(self):
        return self.name


class Tracker(models.Model):
    """Un tracker (controlado por una TCU) en una celda de la grilla."""

    farm = models.ForeignKey(Farm, on_delete=models.CASCADE, related_name="trackers")
    row = models.PositiveSmallIntegerField("fila")
    col = models.PositiveSmallIntegerField("posición")
    # Clave string EXACTA del dict `tcus` de la API (ej. "13"); jamás int().
    tcu_key = models.CharField(
        "clave TCU",
        max_length=16,
        blank=True,
        default="",
        help_text='Clave del dict "tcus" de la API, tal cual (ej. "13"). Vacío = sin asignar.',
    )
    panel_type = models.CharField(
        "tipo de panel",
        max_length=2,
        choices=PANEL_TYPE_TRACKER_CHOICES,
        blank=True,
        default="",
    )

    class Meta:
        verbose_name = "tracker"
        ordering = ["farm", "row", "col"]
        constraints = [
            models.UniqueConstraint(fields=["farm", "row", "col"], name="uniq_tracker_cell"),
            models.UniqueConstraint(
                fields=["farm", "tcu_key"],
                condition=~Q(tcu_key=""),
                name="uniq_tcu_key_per_farm",
            ),
            models.CheckConstraint(check=Q(row__gte=1) & Q(col__gte=1), name="tracker_pos_1based"),
        ]

    def __str__(self):
        label = self.tcu_key or "sin TCU"
        return f"{self.farm} F{self.row}·P{self.col} (TCU {label})"

    def clean(self):
        # Rango contra la grilla del farm (no expresable como CheckConstraint).
        if self.farm_id and (self.row > self.farm.rows or self.col > self.farm.cols):
            raise ValidationError(
                f"La celda F{self.row}·P{self.col} está fuera de la grilla "
                f"({self.farm.rows}×{self.farm.cols})."
            )

    @property
    def effective_panel_type(self) -> str:
        return self.panel_type or self.farm.default_panel_type


class Inverter(models.Model):
    """Un inversor ubicado en la cabecera de una fila."""

    farm = models.ForeignKey(Farm, on_delete=models.CASCADE, related_name="inverters")
    row = models.PositiveSmallIntegerField("fila")
    upstream_inverter_id = models.IntegerField(
        "inversor en la API",
        null=True,
        blank=True,
        help_text="ID del inversor en la API de monitoreo (enlaza los datos vivos).",
    )
    name = models.CharField("nombre", max_length=120, blank=True, default="")

    class Meta:
        verbose_name = "inversor"
        verbose_name_plural = "inversores"
        ordering = ["farm", "row"]
        constraints = [
            models.UniqueConstraint(fields=["farm", "row"], name="uniq_inverter_per_fila"),
            models.UniqueConstraint(
                fields=["farm", "upstream_inverter_id"],
                condition=Q(upstream_inverter_id__isnull=False),
                name="uniq_upstream_inverter_per_farm",
            ),
            models.CheckConstraint(check=Q(row__gte=1), name="inverter_row_1based"),
        ]

    def __str__(self):
        return f"{self.name or 'Inversor'} (fila {self.row}, {self.farm})"

    def clean(self):
        if self.farm_id and self.row > self.farm.rows:
            raise ValidationError(
                f"La fila {self.row} está fuera de la grilla ({self.farm.rows} filas)."
            )
