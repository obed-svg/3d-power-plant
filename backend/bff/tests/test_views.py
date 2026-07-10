from django.contrib.auth.models import User
from django.test import TestCase, override_settings
from django.urls import reverse

from farms.models import Farm, Inverter, Tracker


class BffViewsTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("viewer", "v@x.co", "clave")
        self.client.force_login(self.user)
        self.farm = Farm.objects.create(
            name="La Vaquería", slug="la-vaqueria", upstream_project_id=1, rows=3, cols=2
        )
        Tracker.objects.create(farm=self.farm, row=1, col=1, tcu_key="5", panel_type="1P")
        Inverter.objects.create(farm=self.farm, row=1, upstream_inverter_id=10, name="Inv 1")

    def test_farms_list_shape(self):
        response = self.client.get(reverse("bff:farms_list"))
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(len(data["farms"]), 1)
        farm = data["farms"][0]
        self.assertEqual(farm["slug"], "la-vaqueria")
        self.assertEqual(farm["upstream_project_id"], 1)
        self.assertIn("poll_seconds", data)

    @override_settings(VIEWER_POLL_SECONDS=45)
    def test_poll_seconds_comes_from_settings(self):
        data = self.client.get(reverse("bff:farms_list")).json()
        self.assertEqual(data["poll_seconds"], 45)

    def test_inactive_farms_excluded(self):
        Farm.objects.create(
            name="Apagada", slug="apagada", upstream_project_id=2, is_active=False
        )
        data = self.client.get(reverse("bff:farms_list")).json()
        slugs = [f["slug"] for f in data["farms"]]
        self.assertEqual(slugs, ["la-vaqueria"])

    def test_layout_shape(self):
        response = self.client.get(reverse("bff:farm_layout", args=["la-vaqueria"]))
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["grid"], {"rows": 3, "cols": 2})
        self.assertEqual(
            data["trackers"], [{"row": 1, "col": 1, "tcu_key": "5", "panel_type": "1P"}]
        )
        self.assertEqual(
            data["inverters"], [{"row": 1, "upstream_inverter_id": 10, "name": "Inv 1"}]
        )

    def test_layout_unknown_slug_404(self):
        response = self.client.get(reverse("bff:farm_layout", args=["nope"]))
        self.assertEqual(response.status_code, 404)

    def test_layout_inactive_farm_404(self):
        self.farm.is_active = False
        self.farm.save()
        response = self.client.get(reverse("bff:farm_layout", args=["la-vaqueria"]))
        self.assertEqual(response.status_code, 404)

    def test_anonymous_redirected_to_login(self):
        self.client.logout()
        for url in (reverse("bff:farms_list"), reverse("bff:farm_layout", args=["la-vaqueria"])):
            response = self.client.get(url)
            self.assertEqual(response.status_code, 302, url)
            self.assertIn("/admin/login/", response["Location"])
