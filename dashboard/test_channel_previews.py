from unittest.mock import patch

from django.core import signing
from django.core.cache import cache
from django.test import Client, SimpleTestCase

from .channel_lookup import PREVIEW_SALT


@patch.dict("os.environ", {"YOUTUBE_API_KEY": "test-only"})
class ChannelPreviewTests(SimpleTestCase):
    url = "/channels/previews/"
    first, second = "UC" + "a" * 22, "UC" + "b" * 22

    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)

    def token(self, cid):
        return signing.dumps([cid, "uploads-" + cid], salt=PREVIEW_SALT)

    def video(self, cid, day, privacy="public", broadcast="none", host="i.ytimg.com"):
        return {
            "id": f"clip{day}", "status": {"privacyStatus": privacy},
            "snippet": {"channelId": cid, "title": f"Title {day}", "publishedAt": f"2026-06-{day:02d}T00:00:00Z",
                        "liveBroadcastContent": broadcast, "thumbnails": {
                            "medium": {"url": f"https://{host}/vi/clip{day}/mqdefault.jpg"},
                        }},
        }

    @patch("dashboard.channel_lookup._items")
    def test_search_is_fast_and_visible_results_reuse_batched_public_previews(self, api):
        calls = []

        def fetch(resource, **params):
            calls.append(resource)
            if resource == "search":
                return [{"id": {"channelId": cid}, "snippet": {"title": "Music"}}
                        for cid in (self.first, self.second)]
            if resource == "channels":
                self.assertIn("contentDetails", params["part"])
                return [{"id": cid, "contentDetails": {"relatedPlaylists": {"uploads": "uploads-" + cid}}}
                        for cid in (self.first, self.second)]
            if resource == "playlistItems":
                ids = range(1, 10) if params["playlistId"] == "uploads-" + self.first else [10]
                return [{"contentDetails": {"videoId": f"clip{i}"}} for i in ids]
            self.assertEqual(resource, "videos")
            self.assertEqual(len(params["id"].split(",")), 10)
            return [self.video(self.first, i) for i in (3, 1, 4, 2)] + [
                self.video(self.first, 5, privacy="private"),
                self.video(self.first, 6, privacy="unlisted"),
                self.video(self.first, 7, broadcast="upcoming"),
                self.video(self.first, 8, host="ytimg.com.example.org"),
                self.video(self.second, 9), self.video(self.second, 10),
            ]

        api.side_effect = fetch
        search = self.client.post("/channels/search/", {"q": "Music"}).json()["items"]
        self.assertEqual(calls, ["search", "channels"])
        refs = [c["previewRef"] for c in search]
        result = self.client.post(self.url, {"ref": refs})
        self.assertEqual(result.status_code, 200)
        self.assertNotContains(result, "test-only")
        previews = result.json()["items"]
        self.assertEqual([v["title"] for v in previews[self.first]], ["Title 4", "Title 3", "Title 2"])
        self.assertEqual([v["title"] for v in previews[self.second]], ["Title 10"])
        self.assertEqual(previews[self.first][0]["thumbnail"], "https://i.ytimg.com/vi/clip4/mqdefault.jpg")
        self.assertEqual(previews[self.first][0]["video_id"], "clip4")
        self.assertEqual(self.client.post(self.url, {"ref": refs[::-1]}).json(), result.json())
        self.assertEqual(calls.count("playlistItems"), 2)
        self.assertEqual(calls.count("videos"), 1)

    @patch("dashboard.channel_lookup._items")
    def test_only_recent_signed_search_results_are_accepted(self, api):
        ref = self.token(self.first)
        self.assertEqual(self.client.get(self.url).status_code, 405)
        self.assertEqual(Client(enforce_csrf_checks=True).post(self.url, {"ref": ref}).status_code, 403)
        with patch("django.core.signing.time.time", return_value=100):
            expired = self.token(self.first)
        for refs in ([], [self.first], [ref + "bad"], [ref] * 5, [expired]):
            self.assertEqual(self.client.post(self.url, {"ref": refs}).status_code, 400)
        api.assert_not_called()

    @patch("dashboard.channel_lookup._items")
    def test_empty_channel_is_distinct_from_failed_playlist_and_cached(self, api):
        def fetch(resource, **params):
            if params["playlistId"].endswith(self.second):
                raise OSError("upstream failed")
            return []

        api.side_effect = fetch
        request = {"ref": [self.token(cid) for cid in (self.first, self.second)]}
        expected = {"items": {self.first: []}}
        self.assertEqual(self.client.post(self.url, request).json(), expected)
        cache.set("yt-preview-minute", 20, timeout=60)
        self.assertEqual(self.client.post(self.url, request).json(), expected)
        self.assertEqual(api.call_count, 2)
