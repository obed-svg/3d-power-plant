from django import forms
from django.core.cache import cache
from django.test import TestCase, override_settings

from farms.forms import FALLBACK_HELP, PROJECTS_CACHE_KEY, FarmForm
from farms.models import Farm

FORM_DATA = {
    "name": "La Vaquería",
    "slug": "la-vaqueria",
    "upstream_project_id": "1",
    "rows": "13",
    "cols": "2",
    "default_panel_type": "2P",
    "display_order": "0",
    "is_active": "on",
}


@override_settings(MONITORING_MOCK=True, MONITORING_MOCK_FAIL=[])
class FarmFormUpstreamOkTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_field_becomes_dropdown_with_upstream_projects(self):
        form = FarmForm()
        field = form.fields["upstream_project_id"]
        self.assertIsInstance(field, forms.TypedChoiceField)
        labels = [label for _, label in field.choices]
        self.assertIn("1 — Minigranja La Vaquería", labels)
        self.assertIn("2 — Minigranja Demo Sur", labels)

    def test_save_snapshots_project_name(self):
        form = FarmForm(data=FORM_DATA)
        self.assertTrue(form.is_valid(), form.errors)
        farm = form.save()
        self.assertEqual(farm.upstream_project_name, "Minigranja La Vaquería")

    def test_projects_are_cached(self):
        self.assertIsNone(cache.get(PROJECTS_CACHE_KEY))
        FarmForm()
        self.assertIsNotNone(cache.get(PROJECTS_CACHE_KEY))

    def test_existing_farm_with_unlisted_project_keeps_choice(self):
        farm = Farm.objects.create(
            name="Vieja", slug="vieja", upstream_project_id=999, rows=2, cols=2
        )
        form = FarmForm(instance=farm)
        values = [str(value) for value, _ in form.fields["upstream_project_id"].choices]
        self.assertIn("999", values)


@override_settings(MONITORING_MOCK=True, MONITORING_MOCK_FAIL=["projects"])
class FarmFormUpstreamDownTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_falls_back_to_manual_integer_field(self):
        form = FarmForm()
        field = form.fields["upstream_project_id"]
        self.assertNotIsInstance(field, forms.TypedChoiceField)
        self.assertEqual(field.help_text, FALLBACK_HELP)

    def test_manual_entry_still_saves(self):
        form = FarmForm(data=FORM_DATA)
        self.assertTrue(form.is_valid(), form.errors)
        farm = form.save()
        self.assertEqual(farm.upstream_project_id, 1)
        # Sin upstream no hay nombre que cachear.
        self.assertEqual(farm.upstream_project_name, "")

    def test_admin_never_breaks_when_upstream_down(self):
        # El form debe poder instanciarse sin excepción aunque upstream falle.
        FarmForm()
        FarmForm(instance=None)
