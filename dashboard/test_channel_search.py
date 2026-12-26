from unittest.mock import patch
from urllib.error import HTTPError

from django.core.cache import cache
from django.test import Client, SimpleTestCase


@patch.dict("os.environ", {"YOUTUBE_API_KEY": "search-test-only"})
class ChannelSearchTests(SimpleTestCase):
    url = "/channels/search/"
    first, second = "UC" + "a" * 22, "UC" + "b" * 22

    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)

    @patch("dashboard.channel_lookup._items")
    def test_two_identical_names_keep_ids_order_and_public_metadata(self, api):
        api.side_effect = [
            [{"id": {"channelId": cid}, "snippet": {"title": "Music &amp; News",
                "thumbnails": {"default": {"url": "https://yt3.ggpht.com/photo"}}}}
             for cid in (self.first, self.second, self.first, "bad")],
            [{"id": self.second, "snippet": {"customUrl": "@newsTwo", "country": "IN"},
              "statistics": {"subscriberCount": "25000", "videoCount": "314"}},
             {"id": self.first, "snippet": {"customUrl": "@newsOne", "publishedAt": "2016-02-01T12:20:00Z"},
              "statistics": {"hiddenSubscriberCount": True, "subscriberCount": "54"}}],
        ]
        response = self.client.post(self.url, {"q": "  MusIC   news  "})
        self.assertEqual(response.status_code, 200)
        self.assertNotContains(response, "search-test-only")
        a, b = response.json()["items"]
        self.assertEqual([a["id"], b["id"]], [self.first, self.second])
        self.assertEqual(a["name"], "Music & News")
        self.assertEqual(a["name"], b["name"])
        self.assertEqual(a["handle"], "@newsOne")
        self.assertEqual(b["handle"], "@newsTwo")
        self.assertIsNone(a["subscribers"])
        self.assertEqual(a["created"], "2016-02-01")
        self.assertEqual(b["subscribers"], 25000)
        self.assertEqual(b["videos"], 314)
        self.assertEqual(b["country"], "IN")
        self.assertEqual(b["thumbnail"], "https://yt3.ggpht.com/photo")
        self.assertEqual(api.call_args_list[0].kwargs["type"], "channel")
        self.assertEqual(api.call_args_list[0].kwargs["q"], "MusIC news")
        self.assertEqual(api.call_args_list[1].kwargs["id"], self.first + "," + self.second)
        self.assertEqual(self.client.post(self.url, {"q": "music news"}).json(), response.json())
        self.assertEqual(api.call_count, 2)

    @patch("dashboard.channel_lookup._items")
    def test_non_latin_name_and_missing_metadata(self, api):
        api.side_effect = [[{"id": {"channelId": self.first}, "snippet": {"title": "संगीत",
                            "thumbnails": {"default": {"url": "https://example.org/fake"}}}}], OSError()]
        data = self.client.post(self.url, {"q": "संगीत"}).json()["items"][0]
        self.assertEqual(data["name"], "संगीत")
        self.assertEqual(data["thumbnail"], "")
        self.assertEqual(data["handle"], "")
        self.assertIsNone(data["videos"])

    @patch("dashboard.channel_lookup._items", return_value=[])
    def test_validation_empty_results_and_csrf(self, api):
        self.assertEqual(self.client.get(self.url).status_code, 405)
        self.assertEqual(Client(enforce_csrf_checks=True).post(self.url, {"q": "artist"}).status_code, 403)
        for q in (" ", "@", "x" * 101, "https://example.org/test"):
            self.assertEqual(self.client.post(self.url, {"q": q}).status_code, 400)
        for _ in range(2):
            self.assertEqual(self.client.post(self.url, {"q": "AI"}).json(), {"items": []})
        self.assertEqual(api.call_count, 1)

    @patch("dashboard.channel_lookup._items")
    def test_quota_failure_preserves_cached_results_and_direct_lookup(self, api):
        api.side_effect = [[], HTTPError("private-url", 403, "search-test-only", {}, None)]
        self.client.post(self.url, {"q": "cached"})
        result = self.client.post(self.url, {"q": "another"})
        self.assertNotContains(result, "search-test-only", status_code=429)
        self.assertEqual(self.client.post(self.url, {"q": "new"}).status_code, 429)
        self.assertEqual(self.client.post(self.url, {"q": "cached"}).status_code, 200)
        self.assertEqual(api.call_count, 2)
        with patch("dashboard.channel_lookup.channel_data", return_value={"name": "Chosen", "rows": []}) as load:
            response = self.client.post("/channels/lookup/", {"creator": self.second})
            self.assertEqual(response.status_code, 200)
            load.assert_called_once_with({"id": self.second})
