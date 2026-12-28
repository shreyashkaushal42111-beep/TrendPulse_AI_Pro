from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from accounts.models import Workspace
from api.models import YouTubePost, CollectionSnapshot, Trend


class HomeTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.student = get_user_model().objects.create_user(username="student")
        cls.seller = get_user_model().objects.create_user(username="seller")
        for index, (title, name, views) in enumerate([
            ("Music festival", "Live", 1500), ("Physics lesson #Shorts", "Teacher", 200),
            ("Startup launch", "Business", 450), ("Shortstop practice #shortstop", "Sport", 120),
        ]):
            YouTubePost.objects.create(video_id=str(index), title=title, channel_name=name,
                                       upload_date=timezone.now(), views=views, comments_count=index)

    def test_guests_and_default_account(self):
        page = self.client.get("/")
        self.assertNotContains(page, 'data-switch="personal"')
        self.assertNotContains(page, "Customize")
        videos, shorts = page.context["feeds"]
        self.assertEqual(videos["rows"][0]["channel_name"], "Live")
        self.assertEqual([r["channel_name"] for r in shorts["rows"]], ["Teacher"])
        self.assertEqual(videos["channels"][0]["value"], 1500)
        self.client.force_login(self.student)
        self.assertEqual(self.client.get("/").context["feeds"][0]["id"], "videos")
        self.assertEqual(Workspace.objects.get(user=self.student).role, "General")

    def test_youtube_links_use_public_id_separately_from_analysis(self):
        video = YouTubePost.objects.get(video_id="0")
        video.video_id = "abc-DEF_123"
        video.save()
        for path in ("/", "/discover/?view=videos"):
            page = self.client.get(path)
            self.assertContains(page, 'href="https://www.youtube.com/watch?v=abc-DEF_123" target="_blank"')
            self.assertNotContains(page, 'href="https://www.youtube.com/watch?v=1"')
        self.assertContains(self.client.get("/discover/?view=videos"), f'href="/videos/{video.pk}/"')

    def test_account_feedback_and_public_rankings_are_independent(self):
        url = reverse("channel-feedback")
        self.assertEqual(self.client.post(url, {"channel":"Sport", "action":"hide"}).status_code, 302)
        self.client.force_login(self.seller)
        self.client.post(reverse("preferences"), {"role":"Entrepreneur"})
        def leader():
            return self.client.get("/").context["feeds"][0]["rows"][0]["channel_name"]
        self.assertEqual(leader(), "Business")
        self.client.post(url, {"channel":"Sport", "action":"prefer"})
        self.assertEqual(leader(), "Sport")
        self.client.post(url, {"channel":"Live", "action":"hide"})
        personal, videos, _ = self.client.get("/").context["feeds"]
        self.assertNotIn("Live", [row["channel_name"] for row in personal["rows"]])
        self.assertEqual(videos["rows"][0]["channel_name"], "Live")
        self.assertEqual(self.client.post(url, {"channel":"Sport", "action":"other"}).status_code, 400)
        self.client.post(url, {"channel":"Sport", "action":"remove"})
        self.assertEqual(leader(), "Business")
        self.client.force_login(self.student)
        self.client.post(reverse("preferences"), {"role":"Student"})
        self.assertEqual(leader(), "Teacher")
        self.assertNotContains(self.client.get(reverse("preferences")), "Hidden from For you")
        self.client.post(reverse("preferences"), {"role":"Teacher", "interests":"music"})
        self.assertEqual(leader(), "Live")
        self.client.post(reverse("preferences"), {"role":"Teacher"})
        Workspace.objects.get(user=self.student).watchlist.add(Trend.objects.create(keyword="startup"))
        self.assertEqual(leader(), "Business")

    def test_matched_changes_exclude_new_uploads_and_unavailable_counts(self):
        now = timezone.now()
        def sample(pk, views):
            return {"video_id":str(pk), "views":views, "title":"Collected title"}
        before = CollectionSnapshot.objects.create(captured_at=now-timedelta(hours=6),
            videos=[sample(1,150),sample(2,500),sample(3,None)])
        CollectionSnapshot.objects.create(captured_at=now, previous=before,
            videos=[sample(0,1500),sample(1,200),sample(2,450),sample(3,120)])
        videos = self.client.get("/").context["feeds"][0]
        self.assertEqual([r["name"] for r in videos["channels"]], ["Live","Business","Teacher","Sport"])
        self.assertEqual([r["value"] for r in videos["channels"]], [1500,450,200,120])
        self.assertEqual([r["change"] for r in videos["rows"]], [None,-50,50,None])

    @patch("dashboard.workspace.chart")
    def test_default_chart_and_explicit_archive(self, chart):
        chart.return_value = {"archive":[], "market":"GB", "summary":{}}
        self.client.force_login(self.student)
        self.client.post(reverse("preferences"), {"role":"Student", "home_market":"GB"})
        self.client.patch("/api/me/preferences/", {"interests":"science"}, content_type="application/json")
        self.client.get("/")
        chart.assert_called_once_with("GB")
        self.assertContains(self.client.get("/?market="), "Most viewed")
        self.assertEqual(chart.call_count, 1)
