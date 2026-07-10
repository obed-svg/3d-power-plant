from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase

from farms.models import Farm, Inverter, Tracker


def make_farm(**kwargs):
    defaults = {
        "name": "La Vaquería",
        "slug": "la-vaqueria",
        "upstream_project_id": 7,
        "rows": 13,
        "cols": 2,
        "default_panel_type": "2P",
    }
    defaults.update(kwargs)
    return Farm.objects.create(**defaults)


class FarmTests(TestCase):
    def test_str(self):
        farm = make_farm()
        self.assertEqual(str(farm), "La Vaquería")

    def test_grid_min_1(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                make_farm(slug="x", upstream_project_id=99, rows=0)

    def test_upstream_project_id_unique(self):
        make_farm()
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                make_farm(slug="otra", upstream_project_id=7)


class TrackerTests(TestCase):
    def setUp(self):
        self.farm = make_farm()

    def test_unique_cell(self):
        Tracker.objects.create(farm=self.farm, row=1, col=1, tcu_key="1")
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Tracker.objects.create(farm=self.farm, row=1, col=1, tcu_key="2")

    def test_unique_tcu_key_when_not_empty(self):
        Tracker.objects.create(farm=self.farm, row=1, col=1, tcu_key="7")
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Tracker.objects.create(farm=self.farm, row=2, col=1, tcu_key="7")

    def test_empty_tcu_key_not_unique(self):
        # Varios trackers sin TCU asignada deben poder coexistir.
        Tracker.objects.create(farm=self.farm, row=1, col=1, tcu_key="")
        Tracker.objects.create(farm=self.farm, row=2, col=1, tcu_key="")
        self.assertEqual(self.farm.trackers.count(), 2)

    def test_same_tcu_key_other_farm_ok(self):
        other = make_farm(name="Otra", slug="otra", upstream_project_id=8)
        Tracker.objects.create(farm=self.farm, row=1, col=1, tcu_key="7")
        Tracker.objects.create(farm=other, row=1, col=1, tcu_key="7")
        self.assertEqual(Tracker.objects.filter(tcu_key="7").count(), 2)

    def test_positions_1based(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Tracker.objects.create(farm=self.farm, row=0, col=1)

    def test_clean_rejects_out_of_grid(self):
        tracker = Tracker(farm=self.farm, row=14, col=1)  # farm es 13×2
        with self.assertRaises(ValidationError):
            tracker.clean()
        tracker = Tracker(farm=self.farm, row=1, col=3)
        with self.assertRaises(ValidationError):
            tracker.clean()

    def test_effective_panel_type_inherits(self):
        tracker = Tracker.objects.create(farm=self.farm, row=1, col=1)
        self.assertEqual(tracker.effective_panel_type, "2P")
        tracker.panel_type = "1P"
        self.assertEqual(tracker.effective_panel_type, "1P")

    def test_tcu_key_is_string(self):
        # Las claves se guardan tal cual ("07" != "7").
        Tracker.objects.create(farm=self.farm, row=1, col=1, tcu_key="07")
        Tracker.objects.create(farm=self.farm, row=2, col=1, tcu_key="7")
        self.assertEqual(self.farm.trackers.count(), 2)


class InverterTests(TestCase):
    def setUp(self):
        self.farm = make_farm()

    def test_unique_per_fila(self):
        Inverter.objects.create(farm=self.farm, row=2, upstream_inverter_id=10)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Inverter.objects.create(farm=self.farm, row=2, upstream_inverter_id=11)

    def test_unique_upstream_id_when_set(self):
        Inverter.objects.create(farm=self.farm, row=1, upstream_inverter_id=10)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Inverter.objects.create(farm=self.farm, row=2, upstream_inverter_id=10)

    def test_null_upstream_id_not_unique(self):
        Inverter.objects.create(farm=self.farm, row=1)
        Inverter.objects.create(farm=self.farm, row=2)
        self.assertEqual(self.farm.inverters.count(), 2)

    def test_clean_rejects_out_of_grid(self):
        inverter = Inverter(farm=self.farm, row=14)
        with self.assertRaises(ValidationError):
            inverter.clean()
