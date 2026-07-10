from io import StringIO

from django.core.management import call_command
from django.test import TestCase

from farms.models import Farm


def run_command():
    out = StringIO()
    call_command("load_demo", stdout=out)
    return out.getvalue()


class LoadDemoTests(TestCase):
    def test_creates_la_vaqueria(self):
        output = run_command()
        self.assertIn("20 trackers", output)
        farm = Farm.objects.get(slug="la-vaqueria")
        self.assertEqual((farm.rows, farm.cols), (13, 2))
        self.assertEqual(farm.trackers.count(), 20)
        self.assertEqual(farm.inverters.count(), 5)

    def test_tcu_keys_are_1_to_20_out_of_order(self):
        run_command()
        farm = Farm.objects.get(slug="la-vaqueria")
        keys = list(
            farm.trackers.order_by("row", "col").values_list("tcu_key", flat=True)
        )
        self.assertEqual(set(keys), {str(i) for i in range(1, 21)})
        # Fuera de orden respecto a la grilla (como en campo).
        self.assertNotEqual(keys, [str(i) for i in range(1, 21)])

    def test_grid_shape_matches_plano(self):
        run_command()
        farm = Farm.objects.get(slug="la-vaqueria")
        by_row = {}
        for tracker in farm.trackers.all():
            by_row.setdefault(tracker.row, []).append(tracker.col)
        # Filas 1–6 simples, 7–13 dobles.
        for row in range(1, 7):
            self.assertEqual(by_row[row], [1], f"fila {row}")
        for row in range(7, 14):
            self.assertEqual(sorted(by_row[row]), [1, 2], f"fila {row}")

    def test_two_trackers_in_1p(self):
        run_command()
        farm = Farm.objects.get(slug="la-vaqueria")
        self.assertEqual(farm.trackers.filter(panel_type="1P").count(), 2)

    def test_inverters_in_expected_rows(self):
        run_command()
        farm = Farm.objects.get(slug="la-vaqueria")
        rows = list(farm.inverters.order_by("row").values_list("row", flat=True))
        self.assertEqual(rows, [2, 5, 8, 11, 13])
        ids = set(farm.inverters.values_list("upstream_inverter_id", flat=True))
        self.assertEqual(ids, {10, 11, 12, 13, 14})

    def test_idempotent(self):
        run_command()
        farm_pk = Farm.objects.get(slug="la-vaqueria").pk
        output = run_command()
        self.assertIn("actualizada", output)
        self.assertEqual(Farm.objects.filter(slug="la-vaqueria").count(), 1)
        farm = Farm.objects.get(slug="la-vaqueria")
        self.assertEqual(farm.pk, farm_pk)
        self.assertEqual(farm.trackers.count(), 20)
        self.assertEqual(farm.inverters.count(), 5)
