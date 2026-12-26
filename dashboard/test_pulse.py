from datetime import timedelta

from django.test import TestCase
from django.utils import timezone
from api.models import CollectionSnapshot, YouTubePost
from dashboard.pulse import _latest_counts


class DashboardTests(TestCase):
    def setUp(self):
        _latest_counts.cache_clear()
        self.addCleanup(_latest_counts.cache_clear)

    def test_keyword_series_uses_captured_titles_and_archive_vocabulary(self):
        now = timezone.now()
        YouTubePost.objects.create(video_id="first", title="संगीत संगीत Trailer",
                                   channel_name="Channel", upload_date=now)
        CollectionSnapshot.objects.create(captured_at=now, videos=[
            {"video_id": "first", "title": "संगीत संगीत"},
            {"video_id": "outside", "title": "Trailer TRAILER"}, {"title": "unrelated"}])
        response = self.client.get("/")
        self.assertEqual(response.context["pulse_history"][0]["counts"], {"संगीत": 1, "trailer": 1})
        self.assertEqual(response.context["pulse_history"][0]["size"], 3)
        self.assertEqual(response.context["pulse_history"][0]["matches"],
                         {"संगीत": [response.context["archive"][0]["pk"]]})
        CollectionSnapshot.objects.create(captured_at=now+timedelta(hours=6), videos=[{"title":"unrelated"}])
        data = self.client.get("/").context["pulse_history"]
        self.assertEqual([s["size"] for s in data], [3, 1])
        self.assertEqual(data[-1]["counts"], {})

    def test_empty_archive(self):
        page = self.client.get("/")
        self.assertContains(page, "The India archive is empty")
        self.assertContains(page, "Analyze a YouTube channel")
        self.assertNotContains(page, 'id="pfind-all"')

    def test_public_data_is_bounded_and_safe(self):
        YouTubePost.objects.bulk_create([
            YouTubePost(video_id=str(i), title="</script>title", channel_name="Channel",
                        upload_date=timezone.now(), description="unused field")
            for i in range(301)
        ])
        response = self.client.get("/")
        self.assertContains(response, "Pattern finder")
        self.assertContains(response, "Performance dashboard")
        self.assertContains(response, "Download PDF")
        self.assertContains(response, "pulse-report.js")
        self.assertContains(response, "Ask TrendPulse")
        self.assertContains(response, "Channel analytics")
        self.assertContains(response, "ask-language.js")
        self.assertContains(response, "assistant.js")
        self.assertNotContains(response, "Creator dashboard")
        self.assertNotContains(response, "</script>title")
        self.assertNotContains(response, "unused field")
        self.assertEqual(len(response.context["archive"]), 300)
        self.assertEqual(response.context["summary"]["count"], 301)
        self.assertEqual(response.context["archive"][0]["url"], f"/videos/{YouTubePost.objects.latest('pk').pk}/")
