import json

from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.urls import reverse

from farms.layout import LayoutValidationError, serialize_layout, sync_layout
from farms.models import Farm, Inverter, Tracker


def make_farm(**kwargs):
    defaults = {
        "name": "La Vaquería",
        "slug": "la-vaqueria",
        "upstream_project_id": 1,
        "rows": 3,
        "cols": 2,
    }
    defaults.update(kwargs)
    return Farm.objects.create(**defaults)


def base_payload(**overrides):
    payload = {
        "grid": {"rows": 3, "cols": 2},
        "default_panel_type": "2P",
        "trackers": [
            {"row": 1, "col": 1, "tcu_key": "5", "panel_type": ""},
            {"row": 2, "col": 1, "tcu_key": "1", "panel_type": "1P"},
            {"row": 2, "col": 2, "tcu_key": "2", "panel_type": None},
        ],
        "inverters": [{"row": 2, "upstream_inverter_id": 10, "name": "Inversor 1"}],
    }
    payload.update(overrides)
    return payload


class SyncLayoutTests(TestCase):
    def setUp(self):
        self.farm = make_farm()

    def test_sync_creates_everything_and_returns_canonical(self):
        result = sync_layout(self.farm, base_payload())
        self.assertEqual(self.farm.trackers.count(), 3)
        self.assertEqual(self.farm.inverters.count(), 1)
        self.assertEqual(result["grid"], {"rows": 3, "cols": 2})
        self.assertEqual(result["trackers"][0]["tcu_key"], "5")
        # panel_type None = hereda; "1P" explícito se conserva.
        self.assertIsNone(result["trackers"][0]["panel_type"])
        self.assertEqual(result["trackers"][1]["panel_type"], "1P")

    def test_sync_moves_tracker(self):
        sync_layout(self.farm, base_payload())
        payload = base_payload()
        payload["trackers"][0] = {"row": 3, "col": 1, "tcu_key": "5", "panel_type": ""}
        sync_layout(self.farm, payload)
        cells = set(self.farm.trackers.values_list("row", "col"))
        self.assertIn((3, 1), cells)
        self.assertNotIn((1, 1), cells)

    def test_sync_swaps_tcu_keys(self):
        # El swap de claves entre celdas rompería un diff ingenuo por el
        # unique(farm, tcu_key); el replace canónico lo maneja.
        sync_layout(self.farm, base_payload())
        payload = base_payload()
        payload["trackers"][1]["tcu_key"] = "2"
        payload["trackers"][2]["tcu_key"] = "1"
        sync_layout(self.farm, payload)
        by_cell = {(t.row, t.col): t.tcu_key for t in self.farm.trackers.all()}
        self.assertEqual(by_cell[(2, 1)], "2")
        self.assertEqual(by_cell[(2, 2)], "1")

    def test_shrink_grid_drops_out_of_range(self):
        sync_layout(self.farm, base_payload())
        payload = {
            "grid": {"rows": 1, "cols": 1},
            "default_panel_type": "2P",
            "trackers": [{"row": 1, "col": 1, "tcu_key": "5", "panel_type": ""}],
            "inverters": [],
        }
        sync_layout(self.farm, payload)
        self.farm.refresh_from_db()
        self.assertEqual((self.farm.rows, self.farm.cols), (1, 1))
        self.assertEqual(self.farm.trackers.count(), 1)
        self.assertEqual(self.farm.inverters.count(), 0)

    def test_duplicate_tcu_key_rejected(self):
        payload = base_payload()
        payload["trackers"][2]["tcu_key"] = "5"
        with self.assertRaises(LayoutValidationError) as ctx:
            sync_layout(self.farm, payload)
        self.assertTrue(any("'5'" in e for e in ctx.exception.errors))

    def test_duplicate_cell_rejected(self):
        payload = base_payload()
        payload["trackers"][1] = dict(payload["trackers"][0])
        with self.assertRaises(LayoutValidationError):
            sync_layout(self.farm, payload)

    def test_out_of_range_cell_rejected(self):
        payload = base_payload()
        payload["trackers"][0]["row"] = 4  # grilla 3×2
        with self.assertRaises(LayoutValidationError):
            sync_layout(self.farm, payload)

    def test_invalid_grid_rejected(self):
        with self.assertRaises(LayoutValidationError):
            sync_layout(self.farm, base_payload(grid={"rows": 0, "cols": 2}))

    def test_duplicate_inverter_row_rejected(self):
        payload = base_payload()
        payload["inverters"].append({"row": 2, "upstream_inverter_id": 11, "name": "X"})
        with self.assertRaises(LayoutValidationError):
            sync_layout(self.farm, payload)

    def test_duplicate_inverter_upstream_id_rejected(self):
        payload = base_payload()
        payload["inverters"].append({"row": 3, "upstream_inverter_id": 10, "name": "X"})
        with self.assertRaises(LayoutValidationError):
            sync_layout(self.farm, payload)

    def test_failed_sync_leaves_db_untouched(self):
        sync_layout(self.farm, base_payload())
        bad = base_payload()
        bad["trackers"][0]["row"] = 99
        with self.assertRaises(LayoutValidationError):
            sync_layout(self.farm, bad)
        self.assertEqual(self.farm.trackers.count(), 3)
        self.assertEqual(self.farm.inverters.count(), 1)

    def test_serialize_shape(self):
        Tracker.objects.create(farm=self.farm, row=1, col=1, tcu_key="7", panel_type="1P")
        Inverter.objects.create(farm=self.farm, row=1, upstream_inverter_id=10, name="Inv")
        data = serialize_layout(self.farm)
        self.assertEqual(data["slug"], "la-vaqueria")
        self.assertEqual(data["trackers"], [{"row": 1, "col": 1, "tcu_key": "7", "panel_type": "1P"}])
        self.assertEqual(
            data["inverters"], [{"row": 1, "upstream_inverter_id": 10, "name": "Inv"}]
        )


@override_settings(MONITORING_MOCK=True, MONITORING_MOCK_FAIL=[])
class LayoutViewsTests(TestCase):
    def setUp(self):
        self.farm = make_farm()
        self.admin = User.objects.create_superuser("staff", "s@x.co", "clave")
        self.client.force_login(self.admin)
        self.editor_url = reverse("admin:farms_farm_layout_editor", args=[self.farm.pk])
        self.data_url = reverse("admin:farms_farm_layout_data", args=[self.farm.pk])
        self.save_url = reverse("admin:farms_farm_layout_save", args=[self.farm.pk])

    def test_anonymous_is_redirected_to_login(self):
        self.client.logout()
        for url in (self.editor_url, self.data_url, self.save_url):
            response = self.client.get(url)
            self.assertEqual(response.status_code, 302, url)

    def test_editor_renders_with_initial_layout(self):
        response = self.client.get(self.editor_url)
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "initial-layout")
        self.assertContains(response, "layout-editor")

    def test_layout_data_shape_with_mock(self):
        response = self.client.get(self.data_url)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["layout"]["slug"], "la-vaqueria")
        self.assertTrue(data["tcu_options"]["available"])
        self.assertEqual(len(data["tcu_options"]["keys"]), 20)
        self.assertTrue(data["inverter_options"]["available"])
        self.assertEqual(len(data["inverter_options"]["items"]), 5)

    @override_settings(MONITORING_MOCK_FAIL=["tcus", "inverters"])
    def test_layout_data_degrades_when_upstream_down(self):
        response = self.client.get(self.data_url)
        data = response.json()
        self.assertFalse(data["tcu_options"]["available"])
        self.assertEqual(data["tcu_options"]["keys"], [])
        self.assertFalse(data["inverter_options"]["available"])
        # El layout guardado sigue disponible aunque upstream esté caído.
        self.assertEqual(data["layout"]["slug"], "la-vaqueria")

    def test_save_happy_path_returns_canonical(self):
        response = self.client.post(
            self.save_url, data=json.dumps(base_payload()), content_type="application/json"
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["ok"])
        self.assertEqual(len(data["layout"]["trackers"]), 3)
        self.assertEqual(self.farm.trackers.count(), 3)

    def test_save_invalid_returns_400_with_errors(self):
        payload = base_payload()
        payload["trackers"][2]["tcu_key"] = "5"  # duplicada
        response = self.client.post(
            self.save_url, data=json.dumps(payload), content_type="application/json"
        )
        self.assertEqual(response.status_code, 400)
        data = response.json()
        self.assertFalse(data["ok"])
        self.assertTrue(data["errors"])
        self.assertEqual(self.farm.trackers.count(), 0)

    def test_save_rejects_bad_json(self):
        response = self.client.post(
            self.save_url, data="{no json", content_type="application/json"
        )
        self.assertEqual(response.status_code, 400)

    def test_save_get_not_allowed(self):
        response = self.client.get(self.save_url)
        self.assertEqual(response.status_code, 405)
