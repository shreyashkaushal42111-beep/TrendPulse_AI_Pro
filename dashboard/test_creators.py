from datetime import timedelta
from unittest.mock import patch

from django.core.cache import cache
from django.test import Client, TestCase
from django.utils import timezone

from api.models import CollectionSnapshot, YouTubePost
from .channel_lookup import channel_selector


class CreatorAnalyticsTests(TestCase):
    def test_comparison_with_empty_archive_still_supports_public_lookup(self):
        response=self.client.get("/channels/compare/")
        self.assertContains(response,"Compare channels")
        self.assertContains(response,"Ask TrendPulse")
        self.assertContains(response,"channel-data.js")
        self.assertContains(response,"channel-library.js")
        self.assertNotContains(response,'id="cx-demo"')
        self.assertContains(response,'id="cx-ask"')
        self.assertContains(response,'id="cx-save"')
        self.assertNotContains(self.client.get("/"),"?demo=")
        self.assertNotContains(self.client.get("/channels/"),'id="cr-demo"')
        self.assertContains(response,'action="/channels/lookup/"')
        self.assertEqual(response.context["sample"],[])
        self.assertContains(self.client.get("/channels/"),'href="/channels/compare/"')
        self.assertEqual(self.client.post("/channels/compare/",{}).status_code,405)

    def test_comparison_uses_bounded_samples_and_safe_upload_labels(self):
        now=timezone.now()
        YouTubePost.objects.bulk_create([
            YouTubePost(video_id=str(i),channel_name="Demo" if i<24 else "Other",
                        title="Safe </script> title",views=i,upload_date=now-timedelta(days=i))
            for i in range(27)])
        response=self.client.get("/channels/compare/?handle=demo")
        self.assertNotContains(response,"Safe </script>")
        one,two=response.context["sample"]
        self.assertEqual([one["name"],two["name"]],["Demo","Other"])
        self.assertEqual([len(one["rows"]),len(two["rows"])],[20,3])
        self.assertEqual([row["views"] for row in one["rows"]],list(range(20)))
        self.assertTrue(all(row["url"].startswith("/videos/") for row in one["rows"]))

    def test_data_sources_are_chosen_explicitly(self):
        YouTubePost.objects.create(video_id="one", title="A real upload",
                                   channel_name="First", upload_date=timezone.now())
        page = self.client.get("/channels/")
        self.assertEqual(page.context["records"], [])
        self.assertEqual(page.context["selected_channel"], "")
        for path in ["/channels/", "/channels/compare/"]:
            with self.subTest(path=path):
                self.assertRedirects(self.client.get(path+"?demo=1"), path)
                response = self.client.get(path)
                self.assertNotContains(response, "example-channel.csv")
                self.assertNotContains(response, "Try demo")
                self.assertContains(response, "present.js")
        self.assertRedirects(self.client.get("/channels/?channel=First&demo=1"), "/channels/?channel=First")
        self.assertRedirects(self.client.get("/channels/compare/?demo=1&archive=First"), "/channels/compare/?archive=First")

    def test_channel_paths_and_private_chat(self):
        page = self.client.get("/channels/")
        self.assertContains(page, "Channel analytics")
        self.assertContains(page, "Ask TrendPulse")
        self.assertContains(page, 'action="/channels/lookup/"')
        self.assertContains(page, "ask-analysis.js")
        self.assertContains(page, "creator-selection.js")
        self.assertContains(page, 'id="cr-week"')
        self.assertContains(page, 'id="cr-undo"')
        self.assertContains(page, 'id="cr-tags"')
        self.assertContains(page, 'href="/channels/"')
        self.assertNotContains(page, "Creator analytics")
        self.assertEqual(self.client.post("/channels/", {"question":"private"}).status_code, 405)
        self.assertEqual(self.client.get("/channels/lookup/").status_code, 405)

    def test_no_archive_can_open_csv(self):
        self.assertContains(self.client.get("/creators/"), "Open Studio CSV")
        self.assertEqual(self.client.post("/creators/", {"csv":"data"}).status_code,405)

    def test_creator_chart_uses_only_requested_videos_and_known_counts(self):
        now = timezone.now()
        name = "A & B / चैनल"
        video = YouTubePost.objects.create(title="Safe </script> title", video_id="one",
            channel_name=name, upload_date=now, likes=0, views=12)
        YouTubePost.objects.create(title="Unrelated title", video_id="two", channel_name="Other", upload_date=now)
        YouTubePost.objects.filter(pk=video.pk).update(collected_date=now)
        CollectionSnapshot.objects.create(captured_at=now-timedelta(hours=6),
            videos=[{"video_id":"one","title":"Earlier","views":10,"likes":1}])
        CollectionSnapshot.objects.create(captured_at=now, videos=[
            {"video_id":"one","title":"Current","views":12,"likes":None,"comments_count":1},
            *[{"video_id":str(i),"title":"Unrelated title","views":i} for i in range(4)]])
        response = self.client.get("/creators/", {"channel":name})
        self.assertNotContains(response, "Safe </script>")
        self.assertNotContains(response, "Unrelated title")
        [row] = response.context["records"]
        self.assertIsNone(row["likes"])
        self.assertEqual([point["views"] for point in row["history"]],[10,12])
        self.assertEqual(row["reference"]["views"], {"n":5,"median":2})
        self.assertNotIn("likes",row["reference"])
        self.assertContains(self.client.get(f"/videos/{video.pk}/"), "Channel analytics")
        unknown = self.client.get("/creators/", {"channel":"Absent"})
        self.assertEqual(unknown.context["records"], [])


@patch.dict("os.environ", {"YOUTUBE_API_KEY":"test-only-key"})
class LookupTests(TestCase):
    def setUp(self):
        self.budget = "yt-lookup-hour-"+timezone.now().strftime("%Y%m%d%H")
        cache.delete(self.budget)
        self.addCleanup(cache.delete,self.budget)

    def test_channel_inputs(self):
        for raw in ("@ExampleChannel", "ExampleChannel", "https://www.youtube.com/@ExampleChannel/videos?t=1"):
            self.assertEqual(channel_selector(raw), {"forHandle":"ExampleChannel"})
        self.assertEqual(channel_selector("youtube.com/@संगीत"), {"forHandle":"संगीत"})
        self.assertEqual(channel_selector("UC"+"A"*22), {"id":"UC"+"A"*22})
        for raw in ("", "not a handle", "https://example.org/@x", "https://youtube.com.evil.invalid/@x",
                    "file:///etc/hosts", "https://youtube.com/watch?v=1"):
            self.assertIsNone(channel_selector(raw))

    @patch("dashboard.channel_lookup._items")
    def test_only_public_uploads_and_cache(self,items):
        items.side_effect=[
            [{"id":"UCdemo", "snippet":{"title":"Example","customUrl":"@Example","publishedAt":"2022-07-03T18:54:01Z",
              "description":"Official description"}, "contentDetails":{"relatedPlaylists":{"uploads":"UUdemo"}},
              "statistics":{"hiddenSubscriberCount":True,"subscriberCount":"1000","viewCount":"6000"}}],
            [{"contentDetails":{"videoId":"123"}},{"contentDetails":{"videoId":"456"}}],
            [{"id":"123","snippet":{"channelId":"UCdemo","title":"Real","publishedAt":"2026-11-01T00:00:00Z"},
              "statistics":{"viewCount":"200","likeCount":"0"}},
             {"id":"456","snippet":{"channelId":"UCother","title":"Other"},"statistics":{}}]]
        response = self.client.post("/creators/lookup/", {"creator":"@LocalTestChannel"})
        self.assertEqual(response.status_code,200)
        self.assertNotContains(response, "test-only-key")
        self.assertIsNone(response.json()["publicChannel"]["subscribers"])
        self.assertEqual(response.json()["publicChannel"]["created"],"2022-07-03")
        self.assertEqual(response.json()["publicChannel"]["handle"],"@Example")
        self.assertEqual(response.json()["publicChannel"]["description"],"Official description")
        [video] = response.json()["rows"]
        self.assertEqual(video["likes"],0)
        self.assertIsNone(video["comments"])
        self.assertEqual(video["views"],200)
        self.assertEqual(self.client.post("/creators/lookup/", {"creator":"LocalTestChannel"}).json(),response.json())
        self.assertEqual(items.call_count,3)
        self.assertFalse(YouTubePost.objects.exists())

    @patch("dashboard.channel_lookup.channel_data", side_effect=OSError("test-only-key"))
    def test_errors_and_quota(self,fetch):
        url = "/creators/lookup/"
        self.assertEqual(self.client.get(url).status_code,405)
        self.assertEqual(Client(enforce_csrf_checks=True).post(url, {"creator":"@abc"}).status_code,403)
        self.assertEqual(self.client.post(url, {"creator":"https://example.com/test"}).status_code,400)
        response=self.client.post(url, {"creator":"@missing"})
        self.assertNotContains(response,"test-only-key",status_code=502)
        cache.set(self.budget,12,100)
        self.assertEqual(self.client.post(url, {"creator":"@missing"}).status_code,429)
        self.assertEqual(fetch.call_count,1)
