from datetime import timedelta

import requests
from django.test import SimpleTestCase, override_settings

from upstream.auth import NoAuth, StaticTokenAuth
from upstream.client import MONITORING_PREFIX, MonitoringClient, get_client
from upstream.datetimes import fmt_range_dt, last_minutes_window, now_bogota
from upstream.exceptions import UpstreamError
from upstream.mock import MockMonitoringClient


class FakeResponse:
    def __init__(self, status_code=200, body=None):
        self.status_code = status_code
        self._body = body

    def json(self):
        if isinstance(self._body, Exception):
            raise self._body
        return self._body


class FakeSession:
    def __init__(self, response=None, exc=None):
        self.response = response
        self.exc = exc
        self.last_url = None
        self.last_kwargs = None

    def get(self, url, **kwargs):
        self.last_url = url
        self.last_kwargs = kwargs
        if self.exc:
            raise self.exc
        return self.response


def make_client(response=None, exc=None, auth=None):
    client = MonitoringClient("http://upstream.test", auth=auth)
    client.session = FakeSession(response=response, exc=exc)
    return client


ENVELOPE_OK = {"message": "OK", "error": None, "results": {"data": [{"id": 1, "name": "MG"}]}, "success": True}


class UrlBuildingTests(SimpleTestCase):
    def test_prefix_is_monitoring_not_api_monitoring(self):
        # Erratum de la doc: el alias real es /monitoring, no /api/monitoring.
        self.assertEqual(MONITORING_PREFIX, "/monitoring")
        client = make_client(response=FakeResponse(body=ENVELOPE_OK))
        client.list_projects()
        self.assertTrue(client.session.last_url.startswith("http://upstream.test/monitoring/"))
        self.assertNotIn("/api/", client.session.last_url)

    def test_base_url_trailing_slash_stripped(self):
        client = MonitoringClient("http://upstream.test/")
        self.assertEqual(client._url("/project/"), "http://upstream.test/monitoring/project/")


class AuthTests(SimpleTestCase):
    def test_static_token_header_from_template(self):
        auth = StaticTokenAuth(header="Authorization", template="Bearer {token}", token="abc123")
        self.assertEqual(auth.headers(), {"Authorization": "Bearer abc123"})

    def test_custom_header_and_template(self):
        auth = StaticTokenAuth(header="X-Api-Key", template="{token}", token="k")
        self.assertEqual(auth.headers(), {"X-Api-Key": "k"})

    def test_headers_reach_the_request(self):
        auth = StaticTokenAuth(header="Authorization", template="Token {token}", token="t")
        client = make_client(response=FakeResponse(body=ENVELOPE_OK), auth=auth)
        client.list_projects()
        self.assertEqual(client.session.last_kwargs["headers"], {"Authorization": "Token t"})

    def test_noauth_sends_empty_headers(self):
        client = make_client(response=FakeResponse(body=ENVELOPE_OK), auth=NoAuth())
        client.list_projects()
        self.assertEqual(client.session.last_kwargs["headers"], {})


class EnvelopeTests(SimpleTestCase):
    def test_success_true_returns_results(self):
        client = make_client(response=FakeResponse(body=ENVELOPE_OK))
        self.assertEqual(client.list_projects(), [{"id": 1, "name": "MG"}])

    def test_success_false_raises(self):
        body = {"message": "boom", "error": "detalle", "results": None, "success": False}
        client = make_client(response=FakeResponse(body=body))
        with self.assertRaises(UpstreamError) as ctx:
            client.tcu_status(1)
        self.assertEqual(ctx.exception.source, "tcus")
        self.assertIn("detalle", ctx.exception.detail)

    def test_http_error_raises(self):
        client = make_client(response=FakeResponse(status_code=503, body={}))
        with self.assertRaises(UpstreamError) as ctx:
            client.relay(1)
        self.assertIn("HTTP 503", ctx.exception.detail)

    def test_network_error_raises_upstream_error(self):
        client = make_client(exc=requests.ConnectionError("refused"))
        with self.assertRaises(UpstreamError) as ctx:
            client.relay(1)
        self.assertEqual(ctx.exception.source, "relay")
        self.assertIn("error de red", ctx.exception.detail)

    def test_non_json_raises(self):
        client = make_client(response=FakeResponse(body=ValueError("no json")))
        with self.assertRaises(UpstreamError):
            client.relay(1)

    def test_body_without_envelope_returned_as_is(self):
        # Defensivo: /project/{id}/generation/ no usa el envelope estándar.
        client = make_client(response=FakeResponse(body={"kw": 1}))
        self.assertEqual(client.relay(1), {"kw": 1})

    def test_range_params_formatted_with_offset(self):
        client = make_client(response=FakeResponse(body=ENVELOPE_OK))
        date_from, date_to = last_minutes_window(60)
        client.weather(1, date_from, date_to)
        params = client.session.last_kwargs["params"]
        self.assertTrue(params["date_from"].endswith("-05:00"))
        self.assertTrue(params["date_to"].endswith("-05:00"))


class MockClientTests(SimpleTestCase):
    def test_tcu_status_shape_and_counts(self):
        mock = MockMonitoringClient()
        data = mock.tcu_status(1)
        self.assertEqual(len(data["tcus"]), 20)
        self.assertEqual(data["tcu_online_count"], 18)
        self.assertEqual(data["tcu_offline_count"], 2)
        # Claves string, jamás int.
        self.assertTrue(all(isinstance(k, str) for k in data["tcus"]))

    def test_offline_tcus_have_nulls(self):
        data = MockMonitoringClient().tcu_status(1)
        offline = data["tcus"]["7"]
        self.assertEqual(offline["status"], "offline")
        self.assertIsNone(offline["setpoint"])
        self.assertIsNone(offline["actual"])
        self.assertIsNone(offline["time"])

    def test_stuck_tcu_diverges(self):
        data = MockMonitoringClient().tcu_status(1)
        stuck = data["tcus"]["3"]
        self.assertEqual(stuck["status"], "online")
        self.assertEqual(stuck["actual"], -90.0)

    def test_inverters(self):
        items = MockMonitoringClient().inverters(1)
        self.assertEqual(len(items), 5)
        self.assertEqual(items[0]["dev_name"], "Inversor 1")
        self.assertIn("power", items[0])

    def test_weather_shape(self):
        date_from, date_to = last_minutes_window(60)
        data = MockMonitoringClient().weather(1, date_from, date_to)
        self.assertIn("irradiation", data)
        self.assertIn("unit", data)
        self.assertEqual(data["unit"]["irradiation"], "W/m2")
        self.assertGreater(len(data["irradiation"]), 0)

    def test_quoia_history_is_accumulative(self):
        now = now_bogota()
        data = MockMonitoringClient().quoia_history(1, now - timedelta(hours=5), now)
        values = [point["value"] for point in data.values()]
        self.assertEqual(values, sorted(values))  # registro acumulado: no decrece

    def test_mock_fail_sections(self):
        mock = MockMonitoringClient(fail_sections=["relay", "shelter"])
        with self.assertRaises(UpstreamError):
            mock.relay(1)
        with self.assertRaises(UpstreamError):
            mock.shelter(1, *last_minutes_window(60))
        # Las demás secciones siguen vivas.
        self.assertEqual(len(mock.inverters(1)), 5)

    def test_list_projects(self):
        projects = MockMonitoringClient().list_projects()
        self.assertEqual(projects[0]["name"], "Minigranja La Vaquería")


class FactoryTests(SimpleTestCase):
    @override_settings(MONITORING_MOCK=True, MONITORING_MOCK_FAIL=["relay"])
    def test_factory_returns_mock_with_fail_sections(self):
        client = get_client()
        self.assertIsInstance(client, MockMonitoringClient)
        self.assertEqual(client.fail_sections, {"relay"})

    @override_settings(
        MONITORING_MOCK=False,
        MONITORING_BASE_URL="http://real.test",
        MONITORING_API_TOKEN="tok",
        MONITORING_AUTH_HEADER="Authorization",
        MONITORING_AUTH_TEMPLATE="Bearer {token}",
        MONITORING_TIMEOUT_CONNECT=3.05,
        MONITORING_TIMEOUT_READ=8.0,
    )
    def test_factory_returns_real_client_with_token(self):
        client = get_client()
        self.assertIsInstance(client, MonitoringClient)
        self.assertFalse(client.is_mock)
        self.assertEqual(client.auth.headers(), {"Authorization": "Bearer tok"})
        self.assertEqual(client.base_url, "http://real.test")


class DatetimeTests(SimpleTestCase):
    def test_fmt_range_dt_has_offset(self):
        value = fmt_range_dt(now_bogota())
        self.assertRegex(value, r"^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}-05:00$")
