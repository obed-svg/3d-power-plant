from django.contrib.auth.models import User
from django.test import TestCase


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
