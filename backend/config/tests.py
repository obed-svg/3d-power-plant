from django.contrib.auth.models import User
from django.test import TestCase, override_settings


class EmbedHeadersTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("viewer", "v@x.co", "clave")
        self.client.force_login(self.user)

    def test_framing_denied_by_default(self):
        response = self.client.get("/")
        self.assertNotIn("Content-Security-Policy", response.headers)
        # El middleware de clickjacking mantiene el default (DENY).
        self.assertEqual(response.headers.get("X-Frame-Options"), "DENY")

    @override_settings(EMBED_FRAME_ANCESTORS=["https://solarview.solenium.co"])
    def test_framing_allowed_for_configured_origin(self):
        response = self.client.get("/")
        self.assertEqual(
            response.headers.get("Content-Security-Policy"),
            "frame-ancestors 'self' https://solarview.solenium.co",
        )
        self.assertNotIn("X-Frame-Options", response.headers)


class SpaRoutingTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("viewer", "v@x.co", "clave")

    def test_anonymous_spa_redirects_to_login(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 302)
        self.assertIn("/admin/login/", response["Location"])

    def test_logged_in_spa_serves_index_or_build_notice(self):
        self.client.force_login(self.user)
        response = self.client.get("/")
        # 200 con build de Vite presente; 501 con instrucciones si no hay build.
        self.assertIn(response.status_code, (200, 501))

    def test_deep_links_also_route_to_spa(self):
        self.client.force_login(self.user)
        response = self.client.get("/cualquier/ruta/")
        self.assertIn(response.status_code, (200, 501))

    def test_api_not_captured_by_spa(self):
        self.client.force_login(self.user)
        response = self.client.get("/api/inexistente/")
        self.assertEqual(response.status_code, 404)

    def test_admin_not_captured_by_spa(self):
        response = self.client.get("/admin/login/")
        self.assertEqual(response.status_code, 200)
