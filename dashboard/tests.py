from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from accounts.models import ResearchBrief,Workspace
from api.models import EngagementMetric,Trend,TrendHistory,YouTubePost
from ml.forecast import forecast

class WorkspaceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.trend = Trend.objects.create(keyword="cricket",frequency=7,growth_rate=40)
        for n in [5,7]:
            TrendHistory.objects.create(trend=cls.trend,frequency=n)
        cls.a = get_user_model().objects.create_user("researcher")
        cls.b = get_user_model().objects.create_user("other")
        YouTubePost.objects.create(video_id="match",title="Cricket highlights",channel_name="Sport",upload_date=timezone.now(),views=120)

    def test_public_pages(self):
        for url in ["/","/discover/?q=cricket","/analytics/",reverse("topic",args=[self.trend.pk]),"/api/overview/"]:
            self.assertEqual(self.client.get(url).status_code,200,url)
        self.assertContains(self.client.get("/discover/?q=absent"),"No matching topics")

    def test_private_watchlist_is_idempotent(self):
        self.client.force_login(self.a)
        url = reverse("watch",args=[self.trend.pk])
        for _ in range(2):
            self.client.post(url,{"action":"add"})
        self.assertEqual(Workspace.objects.get(user=self.a).watchlist.count(),1)
        self.client.force_login(self.b)
        watchlist = self.client.get("/watchlist/")
        self.assertContains(watchlist, "Save topics from Explore")
        self.assertNotContains(watchlist, self.trend.keyword)

    def test_watchlist_sign_in_returns_to_filtered_list(self):
        response = self.client.get("/watchlist/?q=cricket")
        self.assertEqual(response.status_code, 302)
        self.assertIn(reverse("login"), response.url)
        self.assertIn("next=/watchlist/", response.url)

    def test_searchable_video_history(self):
        video = YouTubePost.objects.get(video_id="match")
        for n in range(13):
            EngagementMetric.objects.create(video=video, views=n+10, likes=n, comments=n)
        EngagementMetric.objects.create(video=None, views=900)
        result = self.client.get("/analytics/?q=sPoRt")
        self.assertNotContains(result, "prototype")
        self.assertNotContains(result, "Stored engagement estimates")
        self.assertContains(result, "13 results")
        self.assertContains(result, f'/videos/{video.pk}/?panel=history')
        self.assertContains(result, "q=sPoRt&amp;page=2")
        self.assertEqual(result.context["items"][0].views, 22)
        self.assertEqual(self.client.get("/analytics/?q=highlights&page=2").context["items"][0].views, 10)
        self.assertContains(self.client.get("/analytics/?q=unrelated"), "No snapshots matched")
        self.assertContains(self.client.get("/analytics/"), "13 results")

    def test_video_search_shows_metrics_and_preserves_channel_query(self):
        result = self.client.get("/discover/?view=videos&q=Sport")
        self.assertContains(result, "Cricket highlights")
        self.assertContains(result, "/analytics/?q=Sport")
        self.assertContains(result, "Clear filters")
        self.assertNotContains(result, "No matching topics")
        self.assertContains(self.client.get("/discover/?view=videos&q=missing"), "Browse all videos")

    def test_channel_tools_are_available_without_sign_in(self):
        for path in ("/channels/", "/channels/compare/"):
            result = self.client.get(path)
            self.assertContains(result, "saved-channels.js")
            self.assertContains(result, "Saved channels")
            self.assertContains(result, "Focus mode")
            self.assertNotContains(result, "From the India archive")
        self.assertContains(self.client.get("/channels/"), 'id="cr-pin"')

    def test_required_labels_render_before_submit(self):
        marker = '<span class="required-mark" aria-hidden="true">*</span>'
        for path, captions in (
            ("/channels/", ["Find a YouTube channel", "Your question"]),
            ("/channels/compare/", ["First channel</span>", "Second channel"]),
            ("/account/login/", ["Username", "Password"]),
            ("/account/register/", ["Username", "Password", "Password confirmation"]),
        ):
            page = self.client.get(path)
            for caption in captions:
                self.assertContains(page, caption + marker)
        self.client.force_login(self.a)
        preferences = self.client.get("/account/preferences/")
        self.assertContains(preferences, "Role" + marker)
        self.assertNotContains(preferences, "Interests" + marker)
        self.assertContains(self.client.get("/research/"), "What would you like to investigate?" + marker)

    def test_required_field_feedback(self):
        for path in ("/", "/channels/", "/channels/compare/", "/account/login/", "/account/register/"):
            response = self.client.get(path)
            self.assertContains(response, "field-errors.js")
            self.assertContains(response, "field-errors.css")
        page = self.client.post("/account/register/", {})
        self.assertFormError(page.context["form"], "username", "This field is required.")
        html = page.content.decode()
        self.assertLess(html.index('id="id_username"'), html.index('id="id_username_error"'))
        self.assertLess(html.index('id="id_username_error"'), html.index('id="id_username_helptext"'))
        self.assertLess(html.index('id="id_password2"'), html.index('id="id_password2_error"'))

    def test_empty_research_question_stays_under_input(self):
        self.client.force_login(self.a)
        page = self.client.post("/research/", {"question": "   "})
        self.assertContains(page, 'aria-describedby="research-error"')
        self.assertContains(page, 'id="research-error"')
        self.assertContains(page, "Enter a question between 2 and 400 characters.")
        self.assertFalse(ResearchBrief.objects.exists())

    def test_registration_preferences(self):
        response = self.client.post("/account/register/",{"username":"studio-user","password1":"Sailing9MapField!",
                                                          "password2":"Sailing9MapField!"})
        self.assertRedirects(response,"/account/preferences/")
        self.client.post("/account/preferences/",{"role":"Marketer","interests":"cricket"})
        self.assertEqual(Workspace.objects.get(user__username="studio-user").role,"Marketer")

    @patch("ml.research.suggest",side_effect=lambda messages,options:options[0])
    def test_citations_and_private_briefs(self,_model):
        self.client.force_login(self.a)
        res = self.client.post("/api/research/",{"question":"Which trends are rising?"},content_type="application/json")
        self.assertEqual(res.status_code,201)
        data = res.json()
        self.assertEqual(data["sources"][0]["url"],reverse("topic",args=[self.trend.pk]))
        self.assertIn("[1]",data["idea"])
        self.assertContains(self.client.get(reverse("brief",args=[data["id"]])),"cricket")
        self.client.force_login(self.b)
        self.assertEqual(self.client.get(reverse("brief",args=[data["id"]])).status_code,404)
        self.assertEqual(self.client.get("/api/research/").json(),[])

    def test_validation_permissions(self):
        self.assertIn(self.client.post("/api/research/",{}).status_code,[401,403])
        self.client.force_login(self.a)
        self.assertEqual(self.client.post("/api/research/",{"question":" "}).status_code,400)
        self.assertEqual(self.client.post("/refresh/").status_code,403)
        self.assertEqual(self.client.post("/api/trends/",{}).status_code,403)

    def test_sparse_and_flat_forecasts(self):
        self.assertFalse(forecast([2,3])["available"])
        result = forecast([4]*10)
        self.assertEqual(result["estimate"],4)
        self.assertEqual(result["baseline_mae"],0)

    def test_private_preferences_and_watch_api(self):
        self.client.force_login(self.a)
        result = self.client.patch("/api/me/preferences/",{"interests":"music","role":"Agency"},content_type="application/json")
        self.assertEqual(result.json()["role"],"Agency")
        self.assertEqual(self.client.put(f"/api/me/watchlist/{self.trend.pk}/").json()[0]["keyword"],"cricket")
        self.client.force_login(self.b)
        self.assertEqual(self.client.get("/api/me/watchlist/").json(),[])

    def test_video_detail_and_missing_history(self):
        video = YouTubePost.objects.get(video_id="match")
        self.assertContains(self.client.get(reverse("video-detail",args=[video.pk]),{"panel":"forecast"}),"0 of 9")
        self.assertContains(self.client.get(reverse("topic",args=[self.trend.pk]),{"panel":"forecast"}),"2 of 9")

    def test_no_evidence(self):
        from ml.research import agent
        result = agent().invoke({"question":"video zzzqqq","role":"Agency"})
        self.assertFalse(result["sources"])
        self.assertFalse(result["idea"])

    def test_additional_role_actions_use_evidence_and_snapshot_route(self):
        from ml.research import plan, role_actions
        evidence = [{"label":"Trailer","channel":"A","views":100,"likes":4,"comments":2,"text_tone":"neutral","observed":"2026-12-10"}]
        for role, terms in (("Brand",("brand","neutral")),("Agency",("client","100")),
                            ("Social media manager",("post","comments")),("Researcher",("2026-12-10","sample"))):
            options = role_actions(role,evidence)
            self.assertTrue(all("[1]" in opt for opt in options))
            for term in terms:
                self.assertIn(term," ".join(options).lower())
        self.assertEqual(plan({"question":"How has the frequency of trailer changed across snapshots?"})["intent"],"history")

    def test_same_evidence_supports_different_role_actions(self):
        from ml.research import role_actions, topic_query
        self.assertEqual(topic_query("Which videos about trailer should I study?"),"trailer")
        sources = [{"label":"Trailer A","channel":"A","views":100,"likes":5,"comments":1},
                   {"label":"Trailer B","channel":"B","views":80,"likes":8,"comments":4}]
        self.assertTrue(all("retention" in action for action in role_actions("Creator",sources)))
        reach,engagement = role_actions("Marketer",sources)
        self.assertIn("A [1]",reach)
        self.assertIn("B [2]: 15.00",engagement)

    def test_workspace_navigation(self):
        home = self.client.get("/")
        self.assertContains(home,"What are you tracking?")
        self.assertNotContains(home,"Top keywords")
        topic_url = reverse("topic",args=[self.trend.pk])
        self.assertNotContains(self.client.get(topic_url),"Next snapshot forecast")
        self.assertContains(self.client.get(topic_url,{"panel":"videos"}),"Videos mentioning")
        self.client.force_login(self.a)
        self.assertContains(self.client.get("/research/",{"panel":"library"}),"Your first completed brief")
        self.assertNotContains(self.client.get("/research/",{"panel":"library"}),"textarea")

    def test_role_specific_signal_and_private_comparison(self):
        workspace = Workspace.objects.create(user=self.a,role="Agency",interests="crick")
        private = Trend.objects.create(keyword="private-watch-fixture",frequency=1)
        workspace.watchlist.add(self.trend,private)
        self.client.force_login(self.a)
        home = self.client.get("/")
        signal = home.context["signal"]
        self.assertEqual(signal["topic"].delta,2)
        self.assertEqual(signal["reason"],"On your watchlist")
        self.assertIn("client",signal["question"])
        self.assertContains(self.client.get("/research/",{"question":signal["question"]}),signal["question"])
        self.assertContains(self.client.get("/watchlist/compare/"),private.keyword)
        self.client.force_login(self.b)
        self.assertIsNone(self.client.get("/").context["signal"])
        self.assertNotContains(self.client.get("/watchlist/compare/",{"topic":[private.pk,self.trend.pk]}),private.keyword)

    def test_collection_update(self):
        from dashboard.views import store_youtube_batch
        item = {"id":"fixture","snippet":{"title":"Fresh cricket","channelTitle":"Test","publishedAt":"2026-01-01T12:00:00Z"},
                "statistics":{"viewCount":"35","likeCount":"7"}}
        stamp = timezone.now()
        self.assertEqual(store_youtube_batch([item],stamp),(1,1,0))
        self.assertEqual(store_youtube_batch([item],stamp),(1,0,1))
        video = YouTubePost.objects.get(video_id="fixture")
        self.assertEqual(video.engagement_metrics.count(),2)
        self.assertEqual(video.sentiment.video_id,video.pk)
        self.assertEqual(video.collected_date,stamp)


    @patch("ml.research.suggest", side_effect=FileNotFoundError("No local model"))
    @patch("ml.research.semantic_hits", return_value=[])
    def test_dashboard_role_questions_without_weights(self, _search, _model):
        workspace = Workspace.objects.create(user=self.a)
        workspace.watchlist.add(self.trend)
        self.client.force_login(self.a)
        for role, _ in Workspace.ROLES:
            with self.subTest(role=role):
                workspace.role = role
                workspace.save(update_fields=["role"])
                home = self.client.get("/")
                self.assertIn("no-store", home["Cache-Control"])
                question = home.context["signal"]["question"]
                response = self.client.post(reverse("research"), {"question":question})
                brief = ResearchBrief.objects.get(user=self.a, question=question)
                self.assertRedirects(response, reverse("brief", args=[brief.pk]))
                self.assertTrue(brief.result["sources"][0]["observed"])
                self.assertIn("[1]", brief.result["idea"])

    @patch("ml.research.semantic_hits", return_value=[])
    def test_saved_comparison_and_followup_stay_private(self, _search):
        self.client.force_login(self.a)
        anchor = {"id":"old", "label":"Saved video", "views":80, "likes":3, "comments":1,
                  "observed":"2026-01-01", "url":"https://www.youtube.com/watch?v=old",
                  "fact":"80 views", "channel":"Original"}
        parent = ResearchBrief.objects.create(user=self.a, question="Saved", result={"sources":[anchor]})
        url = reverse("brief", args=[parent.pk])
        form = {"mode":"compare", "source":"1", "query":"cricket", "metric":"views"}
        response = self.client.post(url, form)
        child = ResearchBrief.objects.get(parent=parent)
        self.assertRedirects(response, reverse("brief", args=[child.pk]))
        self.assertEqual(child.result["comparison"]["matched"], 1)
        self.assertEqual(child.result["sources"][0]["views"], 80)
        self.assertContains(self.client.get(reverse("download-brief", args=[child.pk])), "Original brief")
        self.client.force_login(self.b)
        self.assertEqual(self.client.post(url, form).status_code, 404)
        self.assertEqual(self.client.get(reverse("download-brief", args=[child.pk])).status_code, 404)
        self.assertEqual(self.client.post(reverse("research-api"), {"question":"Which one?", "parent_id":child.pk},
                                          content_type="application/json").status_code, 404)
        self.assertFalse(ResearchBrief.objects.filter(user=self.b).exists())
