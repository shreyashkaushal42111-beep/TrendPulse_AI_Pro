from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse

from . import youtube_oauth as auth
from .models import YouTubeConnection

CHANNEL = "UC" + "A" * 22
SECOND = "UC" + "B" * 22
TOKENS = {"access_token": "temporary-token", "refresh_token": "persistent-token", "expires_in": 3600,
          "scope": " ".join(auth.SCOPES)}


def reply(data, status=200):
    return Mock(status_code=status, json=lambda: data)


def table(dim, rows):
    return reply({"columnHeaders": [{"name": name} for name in [dim, "creatorContentType", "views"]], "rows": rows})


def regional_videos(rows):
    return reply({"columnHeaders": [{"name": "video"}, {"name": "views"}], "rows": rows})


@patch.dict("os.environ", {"GOOGLE_CLIENT_ID": "test-id", "GOOGLE_CLIENT_SECRET": "private-client"})
class YouTubeTests(TestCase):
    def setUp(self):
        self.owner = get_user_model().objects.create_user("owner")
        self.client.force_login(self.owner)
        self.mine = reverse("youtube-mine")
        self.report = reverse("youtube-report")
        self.connect = reverse("youtube-connect")
        self.callback = reverse("youtube-callback")
        self.disconnect = reverse("youtube-disconnect")

    def link(self, channel=CHANNEL, tokens=TOKENS):
        link = YouTubeConnection(user=self.owner, channel_id=channel, channel_title="My uploads")
        link.credentials = auth.encode(link, tokens)
        link.save()
        return link

    def start(self):
        response = self.client.post(self.connect, secure=True)
        self.assertEqual(response.status_code, 302)
        self.assertTrue(response.url.startswith(auth.AUTH + "?"))
        self.assertNotIn("private-client", response.url)
        params = parse_qs(urlsplit(response.url).query)
        self.assertEqual(set(params["scope"][0].split()), set(auth.SCOPES))
        self.assertEqual(params["code_challenge_method"], ["S256"])
        self.assertEqual(params["access_type"], ["offline"])
        self.assertIn("select_account", params["prompt"][0].split())
        self.assertEqual(params["redirect_uri"], ["https://testserver" + self.callback])
        return {"code": "temporary-code", "state": params["state"][0]}

    def test_unconfigured_and_unsigned(self):
        with patch.dict("os.environ", {"GOOGLE_CLIENT_SECRET": ""}):
            self.assertContains(self.client.get(self.mine), "setup-needed")
            self.assertRedirects(self.client.post(self.connect), self.mine)
        self.client.logout()
        self.assertContains(self.client.get(self.mine), "Sign in to connect")
        self.assertEqual(self.client.post(self.report).status_code, 401)
        self.assertEqual(self.client.get(self.report).status_code, 405)
        self.assertEqual(self.client.post(self.connect).status_code, 302)
        strict = Client(enforce_csrf_checks=True)
        strict.force_login(self.owner)
        for url in [self.report, self.connect, self.disconnect]:
            self.assertEqual(strict.post(url, secure=True).status_code, 403)

    @patch("dashboard.youtube_oauth.requests.post")
    def test_invalid_expired_and_cancelled_consent(self, post):
        for case in ("wrong", "expired", "cancel", "account"):
            params = self.start()
            session = self.client.session
            if case == "wrong":
                params["state"] = "something-else"
            elif case == "expired":
                session[auth.PENDING]["created"] -= 601
            elif case == "account":
                session[auth.PENDING]["user"] += 1
            else:
                params["error"] = "access_denied"
            session.save()
            self.client.get(self.callback, params, secure=True)
            self.assertNotIn(auth.PENDING, self.client.session)
        post.assert_not_called()
        self.assertFalse(YouTubeConnection.objects.exists())

    @patch("dashboard.youtube_oauth.requests.get")
    @patch("dashboard.youtube_oauth.requests.post")
    def test_connect_uses_one_time_state_verified_owner_and_encryption(self, post, get):
        params = self.start()
        verifier = self.client.session[auth.PENDING]["verifier"]
        post.return_value = reply(TOKENS)
        get.return_value = reply({"items": [{"id": CHANNEL, "snippet": {"title": "Private channel"}}]})
        result = self.client.get(self.callback, params, secure=True)
        self.assertEqual(result.url, self.mine)
        self.assertEqual(result["Referrer-Policy"], "no-referrer")
        self.assertEqual(post.call_args.kwargs["data"]["code_verifier"], verifier)
        self.assertTrue(get.call_args.kwargs["params"]["mine"])
        self.client.get(self.callback, params, secure=True)
        self.assertEqual(post.call_count, 1)
        link = YouTubeConnection.objects.get(user=self.owner)
        self.assertEqual(link.channel_id, CHANNEL)
        self.assertNotIn(TOKENS["refresh_token"], link.credentials)
        self.assertEqual(auth.credentials(link)["refresh"], TOKENS["refresh_token"])
        page = self.client.get(self.mine)
        self.assertContains(page, "Private channel")
        self.assertNotContains(page, TOKENS["access_token"])
        self.assertNotContains(page, link.credentials)
        self.assertNotContains(page, "private-client")
        self.assertIn("no-store", page["Cache-Control"])

    @patch("dashboard.youtube_oauth.requests.get")
    @patch("dashboard.youtube_oauth.requests.post")
    def test_partial_consent_does_not_save(self, post, get):
        post.return_value = reply({**TOKENS, "scope": auth.SCOPES[0]})
        get.return_value = reply({"items": [{"id": CHANNEL}]})
        self.client.get(self.callback, self.start(), secure=True)
        self.assertFalse(YouTubeConnection.objects.exists())

    @patch("dashboard.youtube_oauth.requests.get")
    @patch("dashboard.youtube_oauth.requests.post")
    def test_add_renew_and_cancel_preserve_other_channels(self, post, get):
        original = self.link()
        get.return_value = reply({"items": [{"id": SECOND, "snippet": {"title": "Other channel"}}]})
        for token in ("new-channel", "renewed-channel"):
            post.return_value = reply({**TOKENS, "refresh_token": token})
            self.client.get(self.callback, self.start(), secure=True)
            self.assertEqual(self.owner.youtube_connections.count(), 2)
            second = self.owner.youtube_connections.get(channel_id=SECOND)
            self.assertEqual(auth.credentials(second)["refresh"], token)
            page = self.client.get(self.mine)
            self.assertContains(page, "Add channel")
            self.assertContains(page, 'value="' + SECOND + '" selected')
            self.assertContains(page, "My uploads")
            self.assertContains(page, "Other channel")
            self.assertNotContains(page, second.credentials)
        self.client.get(self.callback, {**self.start(), "error": "access_denied"}, secure=True)
        post.return_value = reply({**TOKENS, "scope": auth.SCOPES[0]})
        self.client.get(self.callback, self.start(), secure=True)
        for link in (original, second):
            self.assertEqual(YouTubeConnection.objects.get(pk=link.pk).credentials, link.credentials)

    @patch("dashboard.youtube_oauth.requests.get")
    def test_switch_isolates_tokens_filters_titles_and_formats(self, get):
        self.link()
        self.link(SECOND, {**TOKENS, "access_token": "second-token"})
        for channel, token, count, country in [(CHANNEL, TOKENS["access_token"], 12, "IN"),
                                               (SECOND, "second-token", 55, "GB")]:
            get.reset_mock()
            get.side_effect = [
                table("country", [[country, "SHORTS", count], [country, "VIDEO_ON_DEMAND", count+1]]),
                regional_videos([["V"*11, count+1], ["S"*11, count]]),
                table("video", [["V"*11, "VIDEO_ON_DEMAND", 9999], ["S"*11, "SHORTS", 9999]]),
                reply({"items": [{"id": "V"*11, "snippet": {"channelId": channel, "title": "My video"}}]}),
            ]
            data = self.client.post(self.report, {"channel_id": channel, "switch": "1",
                                                  "country": country, "days": "90"}).json()
            self.assertEqual(data["channel_id"], channel)
            self.assertEqual([(r["country"], r["kind"], r["views"]) for r in data["rows"]],
                             [(country, "Videos", count+1), (country, "Shorts", count)])
            for call in get.call_args_list:
                self.assertEqual(call.kwargs["headers"]["Authorization"], "Bearer " + token)
            for call in get.call_args_list[:3]:
                self.assertEqual(call.kwargs["params"]["ids"], "channel==" + channel)
            self.assertEqual(get.call_args_list[1].kwargs["params"]["filters"], "country==" + country)
            page = self.client.get(self.mine)
            self.assertEqual(page.context["link"].channel_id, channel)
            self.assertContains(page, "My uploads · " + channel)
        # A refresh from a different tab is not a switch.
        get.side_effect = [table("country", [])]
        self.client.post(self.report, {"channel_id": CHANNEL})
        self.assertEqual(self.client.get(self.mine).context["link"].channel_id, SECOND)

    @patch("dashboard.youtube_oauth.requests.post")
    @patch("dashboard.youtube_oauth.requests.get")
    def test_no_implicit_or_foreign_selection_and_only_selected_channel_disconnects(self, get, post):
        first = self.link()
        self.link(SECOND, {**TOKENS, "refresh_token": "other-refresh"})
        other = Client()
        other.force_login(get_user_model().objects.create_user("another-account"))
        self.assertEqual(self.client.post(self.report).status_code, 400)
        for client, channel in [(other, SECOND), (self.client, "UC"+"C"*22), (self.client, "")]:
            values = {"channel_id": channel, "switch": "1"}
            self.assertEqual(client.post(self.report, values).status_code, 403)
            client.post(self.disconnect, values)
        self.client.post(self.disconnect)
        get.assert_not_called()
        post.assert_not_called()
        self.assertEqual(self.owner.youtube_connections.count(), 2)
        post.return_value = reply({})
        self.client.post(self.disconnect, {"channel_id": SECOND})
        self.assertEqual(post.call_args.kwargs["data"]["token"], "other-refresh")
        self.assertEqual(self.owner.youtube_connections.get().credentials, first.credentials)
        self.assertEqual(self.client.get(self.mine).context["link"], first)

    @patch("dashboard.youtube_oauth.requests.get")
    def test_real_country_filters_and_formats_are_preserved(self, get):
        self.link()
        get.side_effect = [
            table("country", [["US", "VIDEO_ON_DEMAND", 900], ["IN", "shorts", 125], ["IN", "videoOnDemand", 51]]),
            regional_videos([["A"*11, 125], ["B"*11, 51], ["C"*11, 400]]),
            table("video", [["B"*11, "videoOnDemand", 9999], ["C"*11, "LIVE_STREAM", 800], ["A"*11, "shorts", 500]]),
            reply({"items": [{"id": "A"*11, "snippet": {"channelId": CHANNEL, "title": "A short"},
                               "statistics": {"viewCount": "999999999"}}]}),
        ]
        response = self.client.post(self.report, {"country": "IN", "days": "7", "channel": "ignored"})
        self.assertIn("no-store", response["Cache-Control"])
        data = response.json()
        self.assertEqual(data["country"], "IN")
        self.assertEqual(data["countries"][0]["code"], "US")
        self.assertIsNone(data["countries"][0]["Shorts"])
        self.assertEqual(data["countries"][1]["Videos"], 51)
        self.assertEqual(data["countries"][1]["Shorts"], 125)
        self.assertEqual([(r["kind"], r["views"]) for r in data["rows"]], [("Shorts", 125), ("Videos", 51)])
        self.assertEqual(data["rows"][0]["title"], "A short")
        self.assertEqual(data["rows"][1]["title"], "B"*11)
        params = get.call_args_list[1].kwargs["params"]
        self.assertEqual(params["ids"], "channel==" + CHANNEL)
        self.assertEqual(params["filters"], "country==IN")
        self.assertEqual(params["dimensions"], "video")
        formats = get.call_args_list[2].kwargs["params"]
        self.assertEqual(formats["filters"], "video==" + ",".join(c*11 for c in "ABC"))
        self.assertEqual(formats["dimensions"], "video,creatorContentType")
        self.assertEqual(params["sort"], "-views")
        self.assertEqual(params["maxResults"], 200)
        self.assertNotIn("statistics", get.call_args.kwargs["params"]["part"])

    @patch("dashboard.youtube_oauth.requests.get")
    def test_selected_country_with_no_uploads_has_no_ranks(self, get):
        self.link()
        get.side_effect = [table("country", []), regional_videos([])]
        response = self.client.post(self.report, {"country": "GB", "days": "90"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["rows"], [])
        self.assertEqual(response.json()["country"], "GB")
        params = get.call_args.kwargs["params"]
        self.assertEqual((params["dimensions"], params["filters"]), ("video", "country==GB"))
        self.assertEqual(get.call_count, 2)

    @patch("dashboard.youtube_oauth.requests.get")
    def test_single_video_keeps_only_country_counts(self, get):
        self.link()
        get.side_effect = [table("country", [["IN", "SHORTS", 12]]),
                           regional_videos([["D"*11, 12]]),
                           table("country", [["US", "SHORTS", 1000], ["IN", "shorts", 12]]),
                           reply({"items": []})]
        data = self.client.post(self.report, {"country": "IN"}).json()
        self.assertEqual([(r["kind"], r["views"]) for r in data["rows"]], [("Shorts", 12)])
        self.assertEqual(get.call_args_list[2].kwargs["params"]["filters"], "video=="+"D"*11)

    @patch("dashboard.youtube_oauth.requests.get")
    def test_ambiguous_or_missing_formats_are_excluded(self, get):
        self.link()
        get.side_effect = [table("country", [["GB", "SHORTS", 8]]),
                           regional_videos([["D"*11, 1], ["E"*11, 7]]),
                           table("video", [["D"*11, "SHORTS", 1], ["D"*11, "VIDEO_ON_DEMAND", 12]])]
        data = self.client.post(self.report, {"country": "GB"}).json()
        self.assertEqual(data["unclassified"], 2)
        self.assertEqual(data["rows"], [])

    @patch("dashboard.youtube_oauth.requests.get")
    @patch("dashboard.youtube_oauth.requests.post")
    def test_refresh_automatic_country_and_no_worldwide_fallback(self, post, get):
        link = self.link()
        post.return_value = reply({"access_token": "renewed", "expires_in": 3600})
        get.side_effect = [reply({}, 401), table("country", [["DE", "SHORTS", 44]]), regional_videos([])]
        response = self.client.post(self.report)
        self.assertEqual(response.json()["country"], "DE")
        self.assertEqual(response.json()["rows"], [])
        self.assertEqual(get.call_args.kwargs["params"]["filters"], "country==DE")
        self.assertEqual(get.call_args.kwargs["headers"]["Authorization"], "Bearer renewed")
        link.refresh_from_db()
        self.assertEqual(auth.credentials(link)["refresh"], TOKENS["refresh_token"])

    @patch("dashboard.youtube_oauth.requests.get")
    def test_no_locations_or_injected_filters(self, get):
        self.link()
        for values in [{"country": "US;video==abc"}, {"days": "999"}]:
            self.assertEqual(self.client.post(self.report, values).status_code, 400)
        get.assert_not_called()
        get.return_value = table("country", [])
        self.assertEqual(self.client.post(self.report).json()["rows"], [])
        self.assertEqual(get.call_count, 1)

    @patch("dashboard.youtube_oauth.requests.post")
    def test_isolation_and_disconnect(self, post):
        self.link()
        other = Client()
        other.force_login(get_user_model().objects.create_user("someone-else"))
        self.assertEqual(other.post(self.report).status_code, 403)
        self.assertNotContains(other.get(self.mine), "My uploads")
        other.post(self.disconnect)
        post.assert_not_called()
        self.assertTrue(YouTubeConnection.objects.exists())
        post.return_value = reply({})
        self.client.post(self.disconnect, {"channel_id": CHANNEL})
        self.assertFalse(YouTubeConnection.objects.exists())
        self.assertEqual(post.call_args.args[0], auth.REVOKE)
        self.assertEqual(post.call_args.kwargs["data"]["token"], TOKENS["refresh_token"])
