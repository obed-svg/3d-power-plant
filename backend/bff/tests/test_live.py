from unittest.mock import patch

from django.contrib.auth.models import User
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse

from bff.aggregator import SECTIONS, get_section, live_snapshot
from farms.models import Farm
from upstream.mock import MockMonitoringClient


class CountingClient(MockMonitoringClient):
    """Mock que cuenta llamadas reales por sección (para probar el cache)."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.calls = {}

    def _count(self, name):
        self.calls[name] = self.calls.get(name, 0) + 1

    def tcu_status(self, project_id):
        self._count("tcus")
        return super().tcu_status(project_id)

    def inverters(self, project_id):
        self._count("inverters")
        return super().inverters(project_id)

    def weather(self, project_id, date_from, date_to):
        self._count("weather")
        return super().weather(project_id, date_from, date_to)

    def relay(self, project_id):
        self._count("relay")
        return super().relay(project_id)

    def quoia_history(self, project_id, init_date, end_date):
        self._count("meter")
        return super().quoia_history(project_id, init_date, end_date)

    def shelter(self, project_id, date_from, date_to):
        self._count("shelter")
        return super().shelter(project_id, date_from, date_to)


@override_settings(MONITORING_MOCK=True, MONITORING_MOCK_FAIL=[])
class AggregatorTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_all_sections_available(self):
        snapshot = live_snapshot(1)
        self.assertEqual(set(snapshot["sections"].keys()), set(SECTIONS))
        for section, envelope in snapshot["sections"].items():
            self.assertTrue(envelope["available"], section)
            self.assertFalse(envelope["stale"], section)
            self.assertIsNone(envelope["error"], section)
            self.assertIsNotNone(envelope["fetched_at"], section)

    def test_section_shapes(self):
        sections = live_snapshot(1)["sections"]
        tcus = sections["tcus"]["data"]
        self.assertEqual(tcus["online"], 18)
        self.assertEqual(tcus["offline"], 2)
        self.assertEqual(len(tcus["items"]), 20)
        self.assertEqual(len(sections["inverters"]["data"]), 5)
        weather = sections["weather"]["data"]
        self.assertIn("value", weather["irradiation"])
        self.assertEqual(weather["irradiation"]["unit"], "W/m2")
        meter = sections["meter"]["data"]
        self.assertIsNotNone(meter["today_kwh"])
        self.assertIn("first", meter)
        self.assertIn("last", meter)
        self.assertGreaterEqual(meter["today_kwh"], 0)
        shelter = sections["shelter"]["data"]
        self.assertTrue(any("PM1" in name for name in shelter))
        self.assertTrue(sections["relay"]["data"]["active"])

    @override_settings(MONITORING_MOCK_FAIL=["relay", "shelter"])
    def test_partial_failure_isolated(self):
        sections = live_snapshot(1)["sections"]
        for down in ("relay", "shelter"):
            self.assertFalse(sections[down]["available"], down)
            self.assertIsNone(sections[down]["data"], down)
            self.assertIn("simulada", sections[down]["error"], down)
        for up in ("tcus", "inverters", "weather", "meter"):
            self.assertTrue(sections[up]["available"], up)

    def test_last_good_becomes_stale(self):
        # 1) Primer snapshot OK → puebla last-good.
        first = live_snapshot(1)["sections"]["relay"]
        self.assertTrue(first["available"])
        original_fetched_at = first["fetched_at"]
        # 2) Se vence el fresh y el upstream cae.
        cache.delete("bff:fresh:1:relay")
        with override_settings(MONITORING_MOCK_FAIL=["relay"]):
            envelope = live_snapshot(1)["sections"]["relay"]
        self.assertTrue(envelope["available"])  # hay dato (viejo)
        self.assertTrue(envelope["stale"])
        self.assertEqual(envelope["fetched_at"], original_fetched_at)
        self.assertIsNotNone(envelope["error"])
        self.assertIsNotNone(envelope["data"])

    def test_failure_without_last_good_is_unavailable(self):
        with override_settings(MONITORING_MOCK_FAIL=["meter"]):
            envelope = live_snapshot(1)["sections"]["meter"]
        self.assertFalse(envelope["available"])
        self.assertFalse(envelope["stale"])
        self.assertIsNone(envelope["data"])

    def test_fresh_cache_prevents_refetch(self):
        client = CountingClient()
        with patch("bff.aggregator.get_client", return_value=client):
            live_snapshot(1)
            live_snapshot(1)  # dentro del TTL → todo sale del cache
        for section in SECTIONS:
            self.assertEqual(client.calls.get(section, 0), 1, section)

    def test_internal_error_never_raises_and_is_generic(self):
        client = MockMonitoringClient()

        def boom(*args, **kwargs):
            raise RuntimeError("detalle interno secreto")

        client.relay = boom
        with patch("bff.aggregator.get_client", return_value=client):
            envelope = live_snapshot(1)["sections"]["relay"]
        self.assertFalse(envelope["available"])
        self.assertIn("error interno", envelope["error"])
        # El detalle real va al log del servidor, jamás al cliente.
        self.assertNotIn("RuntimeError", envelope["error"])
        self.assertNotIn("secreto", envelope["error"])

    def test_meter_tolerates_bare_number_history(self):
        # Defensivo: la doc dice dicts {value, unit}, pero si llegan números
        # planos el medidor degrada con datos en vez de "error interno".
        client = MockMonitoringClient()
        client.quoia_history = lambda project_id, init_date, end_date: {
            "2026-07-11 06:00:00": 100.0,
            "2026-07-11 10:00:00": 350.5,
        }
        with patch("bff.aggregator.get_client", return_value=client):
            envelope = live_snapshot(1)["sections"]["meter"]
        self.assertTrue(envelope["available"])
        self.assertEqual(envelope["data"]["today_kwh"], 250.5)
        self.assertEqual(envelope["data"]["unit"], "kWh")
        self.assertEqual(envelope["data"]["last"]["value"], 350.5)


@override_settings(MONITORING_MOCK=True, MONITORING_MOCK_FAIL=[])
class LiveViewTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user("viewer", "v@x.co", "clave")
        self.client.force_login(self.user)
        self.farm = Farm.objects.create(
            name="La Vaquería", slug="la-vaqueria", upstream_project_id=1, rows=13, cols=2
        )
        self.url = reverse("bff:farm_live", args=["la-vaqueria"])

    def test_live_endpoint_shape(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("generated_at", data)
        self.assertEqual(set(data["sections"].keys()), set(SECTIONS))

    def test_anonymous_redirected(self):
        self.client.logout()
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 302)

    def test_unknown_slug_404(self):
        response = self.client.get(reverse("bff:farm_live", args=["nope"]))
        self.assertEqual(response.status_code, 404)

    @override_settings(DEBUG=True)
    def test_mock_fail_param_in_debug(self):
        response = self.client.get(self.url + "?mock_fail=relay")
        sections = response.json()["sections"]
        self.assertFalse(sections["relay"]["available"])
        self.assertTrue(sections["tcus"]["available"])
        # No contamina el cache: sin el parámetro, relay vuelve a estar OK.
        response = self.client.get(self.url)
        self.assertTrue(response.json()["sections"]["relay"]["available"])

    @override_settings(DEBUG=False)
    def test_mock_fail_param_ignored_without_debug(self):
        response = self.client.get(self.url + "?mock_fail=relay")
        self.assertTrue(response.json()["sections"]["relay"]["available"])
