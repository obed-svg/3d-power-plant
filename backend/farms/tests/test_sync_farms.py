"""
Tests del comando sync_farms contra el mock (proyectos 1 y 2, 20 TCUs,
5 inversores). Lo importante: layout por defecto correcto, idempotencia y
que JAMÁS toque una granja ya configurada por el usuario.
"""

from io import StringIO

from django.core.management import call_command
from django.test import TestCase, override_settings

from farms.models import Farm


def run_command():
    out = StringIO()
    call_command("sync_farms", stdout=out)
    return out.getvalue()


@override_settings(MONITORING_MOCK=True, MONITORING_MOCK_FAIL=[])
class SyncFarmsTests(TestCase):
    def test_creates_farms_for_projects_without_farm(self):
        output = run_command()
        self.assertEqual(Farm.objects.count(), 2)
        farm = Farm.objects.get(upstream_project_id=1)
        self.assertEqual(farm.name, "Minigranja La Vaquería")
        self.assertEqual(farm.upstream_project_name, "Minigranja La Vaquería")
        self.assertEqual(farm.slug, "minigranja-la-vaqueria")
        self.assertTrue(Farm.objects.filter(upstream_project_id=2).exists())
        self.assertIn("creada", output)
        self.assertIn("2 creada(s)", output)

    def test_default_grid_is_2_positions_per_row(self):
        # 20 TCUs → ceil(20/2) = 10 filas × 2 posiciones, default 2P.
        run_command()
        farm = Farm.objects.get(upstream_project_id=1)
        self.assertEqual((farm.rows, farm.cols), (10, 2))
        self.assertEqual(farm.default_panel_type, "2P")
        self.assertEqual(farm.trackers.count(), 20)

    def test_tcu_keys_assigned_in_natural_order_filling_rows(self):
        run_command()
        farm = Farm.objects.get(upstream_project_id=1)
        keys = list(farm.trackers.order_by("row", "col").values_list("tcu_key", flat=True))
        # Orden natural ("2" antes que "10"), llenado por filas: F1·P1="1",
        # F1·P2="2", F2·P1="3", ...
        self.assertEqual(keys, [str(i) for i in range(1, 21)])
        first = farm.trackers.order_by("row", "col").first()
        self.assertEqual((first.row, first.col, first.tcu_key), (1, 1, "1"))

    def test_inverters_equispaced_in_distinct_rows(self):
        # 5 inversores en 10 filas → round((i+0.5)·10/5) = 1, 3, 5, 7, 9.
        run_command()
        farm = Farm.objects.get(upstream_project_id=1)
        inverters = list(farm.inverters.order_by("row"))
        self.assertEqual([i.row for i in inverters], [1, 3, 5, 7, 9])
        self.assertEqual([i.upstream_inverter_id for i in inverters], [10, 11, 12, 13, 14])
        self.assertEqual(
            [i.name for i in inverters],
            ["Inversor 1", "Inversor 2", "Inversor 3", "Inversor 4", "Inversor 5"],
        )

    def test_second_run_is_idempotent(self):
        run_command()
        before = {
            farm.upstream_project_id: (farm.pk, farm.updated_at, farm.trackers.count())
            for farm in Farm.objects.all()
        }
        output = run_command()
        self.assertIn("ya existe", output)
        self.assertIn("2 ya existía(n)", output)
        self.assertEqual(Farm.objects.count(), 2)
        after = {
            farm.upstream_project_id: (farm.pk, farm.updated_at, farm.trackers.count())
            for farm in Farm.objects.all()
        }
        self.assertEqual(before, after)

    def test_existing_farm_is_never_touched(self):
        # El usuario ya configuró el proyecto 1 con su grilla real (13×2):
        # el comando no debe pisarla, pero sí crear la del proyecto 2.
        farm = Farm.objects.create(
            name="La Vaquería", slug="la-vaqueria", upstream_project_id=1, rows=13, cols=2
        )
        output = run_command()
        farm.refresh_from_db()
        self.assertEqual((farm.rows, farm.cols), (13, 2))
        self.assertEqual(farm.trackers.count(), 0)  # no le inventó trackers
        self.assertIn("ya existe", output)
        self.assertTrue(Farm.objects.filter(upstream_project_id=2).exists())
        self.assertEqual(Farm.objects.count(), 2)

    @override_settings(MONITORING_MOCK_FAIL=["tcus"])
    def test_tcus_down_creates_nothing_and_does_not_crash(self):
        output = run_command()
        self.assertEqual(Farm.objects.count(), 0)
        self.assertIn("omitida", output)
        self.assertIn("2 sin datos", output)

    @override_settings(MONITORING_MOCK_FAIL=["inverters"])
    def test_inverters_down_creates_farm_without_inverters(self):
        run_command()
        farm = Farm.objects.get(upstream_project_id=1)
        self.assertEqual(farm.trackers.count(), 20)
        self.assertEqual(farm.inverters.count(), 0)

    def test_slug_collision_gets_project_id_suffix(self):
        # Otra granja (proyecto distinto) ya usa el slug natural del nombre.
        Farm.objects.create(
            name="Otra", slug="minigranja-la-vaqueria", upstream_project_id=99
        )
        run_command()
        farm = Farm.objects.get(upstream_project_id=1)
        self.assertEqual(farm.slug, "minigranja-la-vaqueria-1")

    def test_display_order_is_incremental(self):
        run_command()
        orders = list(
            Farm.objects.order_by("upstream_project_id").values_list("display_order", flat=True)
        )
        self.assertEqual(orders, [1, 2])
