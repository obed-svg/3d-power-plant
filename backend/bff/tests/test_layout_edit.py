"""
Tests de los endpoints de edición de layout del BFF (editor del visor):
GET /api/farms/<slug>/layout-options/ y POST /api/farms/<slug>/layout/.
"""

import json

from django.contrib.auth.models import User
from django.test import Client, TestCase, override_settings
from django.urls import reverse

from farms.models import Farm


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
    # Mismo payload base que farms/tests/test_layout.py.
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


@override_settings(MONITORING_MOCK=True, MONITORING_MOCK_FAIL=[])
class LayoutOptionsViewTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("viewer", "v@x.co", "clave")
        self.client.force_login(self.user)
        self.farm = make_farm()
        self.url = reverse("bff:farm_layout_options", args=["la-vaqueria"])

    def test_options_shape_with_mock(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        # Mismas opciones vivas que el admin, pero SIN el layout.
        self.assertNotIn("layout", data)
        self.assertTrue(data["tcu_options"]["available"])
        self.assertIsNone(data["tcu_options"]["error"])
        self.assertEqual(len(data["tcu_options"]["keys"]), 20)
        # Orden natural: "2" antes que "10"; la "7" está offline en el mock.
        keys = [k["key"] for k in data["tcu_options"]["keys"]]
        self.assertEqual(keys, [str(i) for i in range(1, 21)])
        by_key = {k["key"]: k["status"] for k in data["tcu_options"]["keys"]}
        self.assertEqual(by_key["7"], "offline")
        self.assertTrue(data["inverter_options"]["available"])
        self.assertEqual(len(data["inverter_options"]["items"]), 5)
        self.assertEqual(
            data["inverter_options"]["items"][0], {"id": 10, "dev_name": "Inversor 1"}
        )

    @override_settings(MONITORING_MOCK_FAIL=["tcus", "inverters"])
    def test_options_degrade_when_upstream_down(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)  # jamás 500
        data = response.json()
        self.assertFalse(data["tcu_options"]["available"])
        self.assertEqual(data["tcu_options"]["keys"], [])
        self.assertIsNotNone(data["tcu_options"]["error"])
        self.assertFalse(data["inverter_options"]["available"])
        self.assertEqual(data["inverter_options"]["items"], [])

    def test_unknown_slug_404(self):
        response = self.client.get(reverse("bff:farm_layout_options", args=["nope"]))
        self.assertEqual(response.status_code, 404)

    def test_inactive_farm_404(self):
        self.farm.is_active = False
        self.farm.save()
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 404)

    def test_anonymous_redirected_to_login(self):
        self.client.logout()
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 302)


@override_settings(MONITORING_MOCK=True, MONITORING_MOCK_FAIL=[])
class LayoutSaveViewTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("viewer", "v@x.co", "clave")
        self.client.force_login(self.user)
        self.farm = make_farm()
        self.url = reverse("bff:farm_layout", args=["la-vaqueria"])

    def post_layout(self, payload, client=None, **extra):
        return (client or self.client).post(
            self.url, data=json.dumps(payload), content_type="application/json", **extra
        )

    def test_post_happy_path_updates_db_and_returns_canonical(self):
        response = self.post_layout(base_payload())
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertTrue(data["ok"])
        self.assertEqual(len(data["layout"]["trackers"]), 3)
        self.assertEqual(data["layout"]["grid"], {"rows": 3, "cols": 2})
        self.assertEqual(self.farm.trackers.count(), 3)
        self.assertEqual(self.farm.inverters.count(), 1)

    def test_post_invalid_payload_returns_400_with_errors(self):
        payload = base_payload()
        payload["trackers"][2]["tcu_key"] = "5"  # TCU duplicada
        response = self.post_layout(payload)
        self.assertEqual(response.status_code, 400)
        data = response.json()
        self.assertFalse(data["ok"])
        self.assertTrue(any("'5'" in e for e in data["errors"]))
        self.assertEqual(self.farm.trackers.count(), 0)  # no tocó nada

    def test_post_bad_json_returns_400(self):
        response = self.client.post(
            self.url, data="{no json", content_type="application/json"
        )
        self.assertEqual(response.status_code, 400)
        self.assertFalse(response.json()["ok"])

    def test_get_still_returns_layout(self):
        self.post_layout(base_payload())
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["slug"], "la-vaqueria")
        self.assertEqual(len(data["trackers"]), 3)

    def test_post_unknown_slug_404(self):
        response = self.client.post(
            reverse("bff:farm_layout", args=["nope"]),
            data=json.dumps(base_payload()),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 404)

    def test_post_inactive_farm_404(self):
        self.farm.is_active = False
        self.farm.save()
        response = self.post_layout(base_payload())
        self.assertEqual(response.status_code, 404)

    def test_anonymous_post_redirected_to_login(self):
        self.client.logout()
        response = self.post_layout(base_payload())
        self.assertEqual(response.status_code, 302)

    def test_csrf_enforced_and_cookie_plus_header_works(self):
        # Cliente que SÍ aplica CSRF (el test client normal lo omite).
        client = Client(enforce_csrf_checks=True)
        client.force_login(self.user)

        # Sin token → 403 (la vista no usa csrf_exempt).
        response = self.post_layout(base_payload(), client=client)
        self.assertEqual(response.status_code, 403)

        # farms_list siembra la cookie (@ensure_csrf_cookie); con cookie +
        # header X-CSRFToken el POST pasa.
        client.get(reverse("bff:farms_list"))
        token = client.cookies["csrftoken"].value
        response = self.post_layout(
            base_payload(), client=client, headers={"X-CSRFToken": token}
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["ok"])
