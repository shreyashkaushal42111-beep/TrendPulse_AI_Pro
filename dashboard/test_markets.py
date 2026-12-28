from unittest.mock import patch
from datetime import timedelta
from django.utils import timezone

from django.core.cache import cache
from django.test import TestCase
from django.urls import reverse

from api.models import YouTubePost, CollectionSnapshot
from .markets import chart, INTERNATIONAL, _country


def video(n, channel="A"):
    return {
        "id": str(n).zfill(11),
        "snippet": {
            "title": "New music " + str(n), "channelTitle": "Music",
            "channelId": "UC" + channel*22, "publishedAt": "2026-10-01T01:00:00Z"
        },
        "statistics": {"viewCount": "1024", "likeCount": "0"},
    }


@patch.dict("os.environ", {"YOUTUBE_API_KEY": "chart-test-only"})
class MarketTests(TestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)

    @patch("dashboard.markets._items")
    def test_concurrent_country_request_reuses_first_result(self, items):
        key = "yt-market-v3-IN"
        cache.set(key + "-loading", True, 15)
        result = {"rows": [video(1)]}
        with patch("dashboard.markets.sleep", side_effect=lambda _: cache.set(key, result)):
            self.assertEqual(_country("IN"), result)
        items.assert_not_called()

    @patch("dashboard.markets._items")
    def test_charts_do_not_mix_with_archive_or_double_count(self, items):
        def load(resource, **kw):
            if resource == "channels":
                return [{"id":"UC"+"A"*22,"snippet":{"country":"US"}}]
            return [video(1), video(2, "B")] if kw["regionCode"]=="US" else [video(1)]
        items.side_effect = load
        result = chart("international")
        self.assertEqual(result["summary"]["count"], 2)
        self.assertEqual(items.call_count, len(INTERNATIONAL))
        self.assertEqual({c.kwargs["regionCode"] for c in items.call_args_list}, set(INTERNATIONAL))
        first, other = result["archive"]
        self.assertNotEqual(first["channel_name"], other["channel_name"])
        self.assertIsNone(first["comments_count"])
        self.assertEqual(first["likes"], 0)
        page = self.client.get("/?market=US")
        self.assertContains(page, "Popular in United States")
        self.assertEqual(page.context["pulse_history"], [])
        self.assertEqual(items.call_count, len(INTERNATIONAL)+1)
        self.assertEqual([r["channel_id"] for r in page.context["archive"]], ["UC"+"A"*22])
        self.assertFalse(YouTubePost.objects.exists())
        self.assertFalse(CollectionSnapshot.objects.exists())

    @patch("dashboard.markets._items")
    def test_browser_uses_ids_and_reuses_chart(self, items):
        items.side_effect = [[video(1), video(2), video(3), video(4)],
                             [{"id":"UC"+"A"*22,"snippet":{"country":"IN"}}]]
        feed = self.client.get(reverse("market-channels"), {"market":"IN"}).json()
        self.assertEqual(len(feed["items"]), 1)
        self.assertEqual(len(feed["items"][0]["videos"]), 3)
        self.assertEqual(feed["items"][0]["id"], "UC"+"A"*22)
        self.assertEqual(items.call_args_list[0].kwargs["regionCode"], "IN")
        self.assertEqual(items.call_args_list[1].kwargs["id"], "UC"+"A"*22)
        self.assertEqual(self.client.get("/channels/popular/?market=BAD").status_code, 400)
        self.assertEqual(items.call_count, 2)

    @patch("dashboard.markets._items")
    def test_switch_isolates_country_channels_shorts_and_session(self, items):
        channels = {"UC"+"A"*22:"IN","UC"+"B"*22:"GB"}
        def clip(n, owner, seconds=30, days=1):
            result = video(n, owner)
            result["snippet"].update(title="Short #shorts",publishedAt=(timezone.now()-timedelta(days=days)).isoformat())
            result["contentDetails"] = {"duration":f"PT{seconds}S"}
            return result
        def source(resource, **kw):
            if resource == "channels":
                return [{"id":id,"snippet":{"country":code},
                         "contentDetails":{"relatedPlaylists":{"uploads":"UU"+id[2:]}}}
                        for id,code in channels.items()]
            if resource == "playlistItems":
                return [{"contentDetails":{"videoId":"00000000006"}}]
            if "id" in kw:
                blocked = clip(10, "A")
                blocked["contentDetails"]["regionRestriction"] = {"blocked": ["IN"]}
                return [clip(6,"A"),clip(7,"A",days=30),clip(8,"B"),clip(9,"A",seconds=181),blocked]
            restricted = video(11)
            restricted["contentDetails"] = {"regionRestriction": {"allowed": ["GB"]}}
            return [video(1),video(2,"B"),clip(3,"A"),clip(4,"B"),video(5,"C"),restricted]
        items.side_effect = source
        page=self.client.get("/?market=IN")
        self.assertEqual([r["video_id"] for r in page.context["archive"]], ["00000000001"])
        self.assertContains(page,"Top channels in India")
        self.assertContains(page,"Rank by views in India")
        self.assertContains(page,"#1<small>IN chart</small>")
        self.assertEqual(page.context["feeds"][0]["channels"][0]["value"], 1)
        self.assertContains(self.client.get("/channels/"), 'value="IN" selected>India')
        shorts=self.client.get("/?market=IN&feed=shorts")
        self.assertEqual({r["video_id"] for r in shorts.context["archive"]},{"00000000003","00000000006"})
        self.assertContains(shorts,"Last 14 days")
        self.assertContains(shorts,"#3<small>IN chart</small>")
        self.assertContains(shorts,"<small>posted</small>")
        self.assertNotContains(shorts,"Most viewed tagged clips")
        self.client.get("/?market=GB")
        uk=self.client.get("/")
        self.assertEqual([r["video_id"] for r in uk.context["archive"]],["00000000002"])
        self.assertContains(uk, "#2<small>GB chart</small>")
        self.assertContains(self.client.get("/channels/compare/"),'value="GB" selected>United Kingdom')
        self.assertContains(self.client.get("/?market="),"The India archive is empty")

    @patch("dashboard.markets._items")
    def test_regional_order_ignores_worldwide_views(self, items):
        def result(n, views, short=False):
            item = video(n)
            item["statistics"]["viewCount"] = str(views)
            if short:
                item["snippet"].update(title="Clip #Shorts", publishedAt=timezone.now().isoformat())
                item["contentDetails"] = {"duration": "PT35S"}
            return item

        items.side_effect = [[result(1, 2), result(2, 9000), result(3, 4, True), result(4, 9999, True)],
                             [{"id": "UC"+"A"*22, "snippet": {"country": "IN"}}]]
        for tab, expected in [("videos", [1, 2]), ("shorts", [3, 4])]:
            page = self.client.get("/", {"market": "IN", "feed": tab})
            rows = next(f["rows"] for f in page.context["feeds"] if f["id"] == tab)
            self.assertEqual([r["chart_rank"] for r in rows], expected)

    @patch("dashboard.markets._items")
    def test_partial_and_missing_results_are_explicit(self, items):
        def load(resource, **params):
            if params["regionCode"]=="JP":
                return [video(1)]
            raise OSError("unavailable")
        items.side_effect = load
        page = self.client.get("/?market=international")
        self.assertContains(page, "Some charts are unavailable")
        self.assertEqual(page.context["coverage"], "Japan")
        self.assertContains(self.client.get("/?market=GB"), "This chart is unavailable")
        self.assertEqual(self.client.get("/channels/popular/?market=GB").status_code, 503)

    def test_simple_home_and_planner(self):
        home = self.client.get("/")
        self.assertContains(home, 'id="home-query"')
        self.assertNotContains(home, 'Find a channel<span class="required-mark"')
        self.assertContains(home, 'value="CH"')
        self.assertContains(home, '>Switzerland</option>')
        self.assertContains(home, "country-picker.js")
        self.assertContains(self.client.get("/discover/"), 'id="explore-market"')
        self.assertContains(self.client.get("/channels/compare/"), 'value="KE">Kenya')
        self.assertContains(home, 'href="/shorts/"')
        self.assertContains(home, 'class="simple"')
        self.assertContains(self.client.get("/shorts/"), "Shorts planner")
        self.assertContains(self.client.get("/channels/compare/"), "Browse channels by country")
