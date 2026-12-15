from datetime import timedelta
from types import SimpleNamespace

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from dashboard import scheduled_refresh as job
from unittest.mock import patch

from django.test import Client, TestCase
from django.utils import timezone
from django.urls import reverse
from api.collection_schedule import current_slot
from api.models import CollectionRun, CollectionSnapshot, TrendHistory, EngagementMetric, YouTubePost
from dashboard.views import store_youtube_batch

@patch.dict("os.environ", {"YOUTUBE_API_KEY": "fixture"})
class ScheduledRefreshTests(TestCase):
    def setUp(self):
        self.client = Client(enforce_csrf_checks=True)
        self.url = reverse("scheduled-youtube-refresh")
        self.item = {"id": "one", "snippet": {"title": "Cricket match", "channelTitle": "A",
                     "publishedAt": "2026-01-01T12:00:00Z"}, "statistics": {"viewCount": "20"}}

    def test_workflow_identity(self):
        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        now = int(timezone.now().timestamp())
        claims = dict(iss=job.ISSUER, aud=job.AUDIENCE, iat=now, nbf=now-1, exp=now+180,
                      repository_id="1347036395", workflow_ref=job.WORKFLOW,
                      ref="refs/heads/main", event_name="schedule")
        def signed(**overrides):
            return jwt.encode({**claims, **overrides}, key, algorithm="RS256", headers={"kid":"test"})
        with patch.object(job.KEYS, "get_signing_keys", return_value=[
                SimpleNamespace(key_id="test", key=key.public_key())]):
            self.assertTrue(job.authorized(signed()))
            for change in (dict(exp=now-100), dict(aud="elsewhere"), dict(repository_id="1"),
                           dict(ref="refs/heads/test"), dict(event_name="pull_request"),
                           dict(workflow_ref="other"), dict(iss="other")):
                self.assertFalse(job.authorized(signed(**change)))

    def test_unsigned_rejected(self):
        self.assertEqual(self.client.get(self.url).status_code, 405)
        self.assertEqual(self.client.post(self.url).status_code, 403)
        self.assertEqual(self.client.post(self.url, HTTP_AUTHORIZATION="Bearer x.y.z").status_code, 403)
        self.assertFalse(CollectionRun.objects.exists())

    @patch("dashboard.scheduled_refresh.authorized", return_value=True)
    @patch("dashboard.views.build")
    def test_retry_then_next_slot(self, build, auth):
        fetch = build.return_value.videos.return_value.list.return_value.execute
        fetch.return_value = {"items": []}
        submit = lambda: self.client.post(self.url, HTTP_AUTHORIZATION="Bearer test")
        self.assertEqual(submit().status_code, 503)
        self.assertFalse(CollectionSnapshot.objects.exists())
        fetch.return_value = {"items": [self.item]}
        first = submit()
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.json()["videos"], 1)
        self.assertEqual(submit().json(), first.json())
        self.assertEqual(fetch.call_count, 2)
        self.item["statistics"]["viewCount"] = "75"
        with patch("django.utils.timezone.now", return_value=timezone.now()+timedelta(hours=6)):
            self.assertEqual(submit().status_code, 200)
        newest, previous = CollectionSnapshot.objects.all()
        self.assertEqual(newest.previous, previous)
        self.assertEqual(previous.videos[0]["views"], 20)
        self.assertIsNone(previous.videos[0]["likes"])
        self.assertEqual(YouTubePost.objects.get().views, 75)
        self.assertEqual(EngagementMetric.objects.count(), 2)
        self.assertEqual(TrendHistory.objects.filter(trend__keyword="cricket").count(), 2)
        self.assertEqual(CollectionRun.objects.filter(next_step="complete").count(), 2)

    @patch("dashboard.scheduled_refresh.authorized", return_value=True)
    @patch("dashboard.views.build")
    def test_manual_capture_already_in_slot(self, build, auth):
        stamp = timezone.now()
        store_youtube_batch([self.item], stamp)
        response = self.client.post(self.url, HTTP_AUTHORIZATION="Bearer test")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["slot"], current_slot(stamp)[1])
        build.assert_not_called()
        self.assertEqual(EngagementMetric.objects.count(), 1)
