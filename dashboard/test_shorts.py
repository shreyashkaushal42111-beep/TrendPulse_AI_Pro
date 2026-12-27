from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse

from accounts.models import ShortPlan


class PlannerTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = get_user_model().objects.create_user(username="planner-owner")
        cls.other = get_user_model().objects.create_user(username="other-user")

    def setUp(self):
        self.client.force_login(self.owner)
        self.id_header = {"HTTP_X_PLANNER_ACCOUNT": str(self.owner.pk)}
        self.url = reverse("shorts-api")
        self.item = dict(id="shared-key", title="First draft", channel="@science", stage="Idea",
                         url="https://youtube.com/shorts/0123456789A", date="2027-01-08", notes="Line 1\n🎙️")

    def post(self, action, plan, client=None):
        return (client or self.client).post(self.url, {"action":action, "plan":plan},
                                             content_type="application/json", **self.id_header)

    def test_account_only_cache_and_csrf(self):
        anon = Client()
        self.assertEqual(anon.get(self.url).status_code, 401)
        self.assertEqual(self.post("create", self.item, anon).status_code, 401)
        strict = Client(enforce_csrf_checks=True)
        strict.force_login(self.owner)
        self.assertEqual(self.post("create", self.item, strict).status_code, 403)
        self.assertIn("no-store", self.client.get("/shorts/")["Cache-Control"])
        self.assertIn("no-store", self.client.get(self.url, **self.id_header)["Cache-Control"])
        self.assertFalse(ShortPlan.objects.exists())

    def test_account_switch_and_private_access(self):
        row = self.post("create", {**self.item, "user":self.other.pk}).json()["plans"][0]
        self.assertEqual(ShortPlan.objects.get().user_id, self.owner.pk)
        self.client.force_login(self.other)
        self.assertNotContains(self.client.get("/shorts/"), "First draft")
        self.assertEqual(self.post("create", self.item).status_code, 403)
        self.id_header["HTTP_X_PLANNER_ACCOUNT"] = str(self.other.pk)
        self.assertEqual(self.client.get(self.url, **self.id_header).json()["plans"], [])
        for action in ("update","remove"):
            result = self.post(action, row)
            self.assertEqual(result.status_code, 409)
            self.assertEqual(result.json()["plans"], [])
        self.assertEqual(self.post("create", {**self.item,"title":"My plan"}).status_code, 200)
        self.assertEqual(ShortPlan.objects.count(), 2)
        self.assertEqual(ShortPlan.objects.get(user=self.owner).title, self.item["title"])

    def test_devices_sync_and_stale_edits_never_overwrite_or_resurrect(self):
        phone = Client()
        phone.force_login(self.owner)
        created = self.post("create", self.item).json()["plans"][0]
        self.assertEqual(self.post("create", self.item).json()["plans"], [created])
        self.assertEqual(self.post("create", {**self.item, "notes":"Changed"}).status_code, 409)
        self.assertEqual(phone.get("/shorts/").context["account_plans"], [created])
        ready = self.post("update", {**created, "stage":"Ready"}, phone).json()["plans"][0]
        self.assertNotEqual(created["revision"], ready["revision"])
        self.assertEqual(self.post("update", created).status_code, 409)
        self.assertEqual(self.post("remove", created).status_code, 409)
        self.assertEqual(self.client.get(self.url, **self.id_header).json()["plans"], [ready])
        self.assertEqual(self.post("remove", ready).json()["plans"], [])
        self.assertEqual(self.post("update", ready, phone).status_code, 409)
        restored = self.post("create", ready).json()["plans"][0]
        self.assertEqual(restored["stage"], "Ready")
        self.assertNotEqual(restored["revision"], ready["revision"])

    def test_import_retries_preserve_newer_account_version(self):
        def move(items):
            return self.client.post(self.url, {"action":"import","plans":items},
                                    content_type="application/json", **self.id_header)
        self.assertEqual(move([self.item, {**self.item,"id":"other","date":"2026-02-31"}]).status_code,400)
        self.assertFalse(ShortPlan.objects.exists())
        row = move([self.item]).json()["plans"][0]
        self.assertEqual(move([self.item]).json()["plans"], [row])
        self.post("update", {**row,"notes":"Account edit"})
        latest = move([self.item]).json()["plans"]
        self.assertEqual(len(latest), 1)
        self.assertEqual(latest[0]["notes"], "Account edit")

    def test_invalid_values_are_rejected(self):
        for field, value in (("title"," "),("title","a"*161),("stage","Submitted"),("date","2026-02-31"),
                             ("url","https://youtube.com.example.com/watch?v=0123456789A"),
                             ("url","javascript:alert(1)"),("notes",[]),("notes","\x00"),("id","bad id")):
            with self.subTest(field=field):
                self.assertEqual(self.post("create",{**self.item,field:value}).status_code,400)
        self.assertFalse(ShortPlan.objects.exists())
