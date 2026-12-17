from django.test import TestCase
from django.utils import timezone
from api.models import YouTubePost


class DashboardTests(TestCase):
    def test_empty_archive(self):
        self.assertContains(self.client.get("/"), "Awaiting the first collection")

    def test_public_data_is_bounded_and_safe(self):
        YouTubePost.objects.bulk_create([
            YouTubePost(video_id=str(i), title="</script>title", channel_name="Channel",
                        upload_date=timezone.now(), description="unused field")
            for i in range(301)
        ])
        response = self.client.get("/")
        self.assertContains(response, "Pattern finder")
        self.assertNotContains(response, "</script>title")
        self.assertNotContains(response, "unused field")
        self.assertEqual(len(response.context["archive"]), 300)
        self.assertEqual(response.context["summary"]["count"], 301)
        self.assertEqual(response.context["archive"][0]["url"], f"/videos/{YouTubePost.objects.latest('pk').pk}/")
