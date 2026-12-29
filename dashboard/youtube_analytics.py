"""Private country rankings from the owner's YouTube Analytics reports."""
import re
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.http import JsonResponse
from django.shortcuts import render
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.debug import sensitive_variables
from django.views.decorators.http import require_GET, require_POST

from .countries import COUNTRIES
from .markets import selected_market
from .models import YouTubeConnection
from .youtube_oauth import DATA, Expired, UNAVAILABLE, YouTubeError, access_token, configured, google

REPORTS = "https://youtubeanalytics.googleapis.com/v2/reports"
FORMATS = {"videoondemand": "Videos", "shorts": "Shorts", "livestream": "Live", "story": "Story"}


@never_cache
@require_GET
def mine(request):
    links = []
    if request.user.is_authenticated:
        links = list(request.user.youtube_connections.defer("credentials").order_by("channel_title", "pk"))
    link = max(links, key=lambda item: item.last_selected_at or item.connected_at, default=None)
    titles = Counter(item.channel_title.casefold() for item in links)
    for item in links:
        item.show_id = titles[item.channel_title.casefold()] > 1
    market = selected_market(request)
    return render(request, "studio/youtube_mine.html", {
        "section": "my-youtube", "link": link, "links": links, "configured": configured(), "countries": COUNTRIES,
        "market": market if market in COUNTRIES else "",
    })


def records(payload, *dimensions):
    if not payload.get("rows") and (payload.get("columnHeaders") or payload.get("kind") == "youtubeAnalytics#resultTable"):
        return
    headers = [h["name"] for h in payload.get("columnHeaders", [])]
    if not {"views", *dimensions}.issubset(headers):
        raise YouTubeError(UNAVAILABLE)
    for values in payload.get("rows") or []:
        if len(values) != len(headers):
            raise YouTubeError(UNAVAILABLE)
        row = dict(zip(headers, values))
        count = row["views"]
        if type(count) is int and 0 <= count < 2**53:
            yield row


def content_type(row):
    # The API can return videoOnDemand / shorts as well as the documented enum names.
    return FORMATS.get(str(row["creatorContentType"]).replace("_", "").lower())


@sensitive_variables("token")
def upload_formats(token, params, ids):
    """Use the upload filter for attribution. Never use its views for country rankings."""
    types = defaultdict(set)
    for i in range(0, len(ids), 50):
        group = ids[i:i+50]
        filters = "video==" + ",".join(group)
        if len(group) == 1:
            # Single-value filters need no grouping by video.
            data = google(REPORTS, token=token, params={
                **params, "dimensions": "country,creatorContentType", "filters": filters,
            })
            for row in records(data, "country", "creatorContentType"):
                types[group[0]].add(content_type(row))
        else:
            data = google(REPORTS, token=token, params={
                **params, "dimensions": "video,creatorContentType", "filters": filters,
                "sort": "-views", "maxResults": 200,
            })
            for row in records(data, "video", "creatorContentType"):
                if row["video"] in group:
                    types[row["video"]].add(content_type(row))
    return {video: next(iter(kinds)) for video, kinds in types.items() if len(kinds) == 1}


@sensitive_variables("token")
def rankings(link, token, country, days):
    # YouTube Analytics reports calendar days in Pacific time. Latest days may be delayed.
    end = datetime.now(ZoneInfo("America/Los_Angeles")).date() - timedelta(days=1)
    start = end - timedelta(days=days - 1)
    params = {"ids": "channel==" + link.channel_id, "startDate": start.isoformat(),
              "endDate": end.isoformat(), "metrics": "views"}
    geography = google(REPORTS, token=token, params={**params, "dimensions": "country,creatorContentType"})
    by_country = {}
    for row in records(geography, "country", "creatorContentType"):
        code, kind = row["country"], content_type(row)
        if code in COUNTRIES and kind in ("Videos", "Shorts"):
            by_country.setdefault(code, Counter())[kind] += row["views"]
    countries = [{"code": code, "name": COUNTRIES[code], "Videos": values.get("Videos"), "Shorts": values.get("Shorts")}
                 for code, values in by_country.items()]
    countries.sort(key=lambda c: (c["Videos"] or 0) + (c["Shorts"] or 0), reverse=True)
    if not country and countries:
        country = countries[0]["code"]
    report = {"country": country, "countries": countries, "rows": [], "limited": False, "unclassified": 0,
              "start": start.isoformat(), "end": end.isoformat()}
    if not country:
        return report
    # The regional top-video query may reject a second dimension. Fetch only
    # its country-filtered counts and resolve upload types independently.
    data = google(REPORTS, token=token, params={
        **params, "dimensions": "video", "filters": "country==" + country,
        "sort": "-views", "maxResults": 200,
    })
    report["limited"] = len(data.get("rows") or []) >= 200
    counts = Counter()
    for row in records(data, "video"):
        video = row["video"]
        if isinstance(video, str) and re.fullmatch(r"[\w-]{11}", video, re.ASCII):
            counts[video] += row["views"]
    formats = upload_formats(token, params, list(counts))
    report["unclassified"] = sum(not formats.get(video) for video in counts)
    ids = [video for video in counts if formats.get(video) in ("Videos", "Shorts")]
    titles = {}
    for i in range(0, len(ids), 50):
        try:
            metadata = google(DATA + "videos", token=token, params={
                "part": "snippet", "id": ",".join(ids[i:i+50]), "fields": "items(id,snippet(title,channelId))",
            })
        except YouTubeError:
            # Titles are optional. Keep the actual Analytics counts even if quota is limited.
            break
        for item in metadata.get("items", []):
            snippet = item.get("snippet", {})
            if snippet.get("channelId") == link.channel_id:
                titles[item["id"]] = snippet.get("title")
    report["rows"] = [{"country": country, "video_id": video, "title": titles.get(video) or video,
                       "kind": formats[video], "views": counts[video]} for video in ids]
    return report


@never_cache
@require_POST
def report(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in again to view this channel."}, status=401)
    country = request.POST.get("country", "")
    days = request.POST.get("days", "28")
    if (country and country not in COUNTRIES) or days not in ("7", "28", "90"):
        return JsonResponse({"error": "Choose a valid country and date range."}, status=400)
    if not configured():
        return JsonResponse({"error": "Connect your channel to see its rankings."}, status=403)
    links = request.user.youtube_connections.all()
    channel_id = request.POST.get("channel_id")
    if channel_id is not None:
        links = links.filter(channel_id=channel_id)
    try:
        # Older single-channel pages can omit the ID only when the choice is unambiguous.
        link = links.get()
    except YouTubeConnection.MultipleObjectsReturned:
        return JsonResponse({"error": "Choose a connected channel."}, status=400)
    except YouTubeConnection.DoesNotExist:
        return JsonResponse({"error": "This channel is not connected. Reload My YouTube."}, status=403)
    if channel_id and request.POST.get("switch") == "1":
        # Remember the choice before waiting for Google so a slow report cannot undo a later switch.
        links.filter(pk=link.pk).update(last_selected_at=timezone.now())
    try:
        try:
            data = rankings(link, access_token(link), country, int(days))
        except Expired:
            data = rankings(link, access_token(link, force=True), country, int(days))
    except YouTubeError as exc:
        return JsonResponse({"error": str(exc)}, status=502)
    if not YouTubeConnection.objects.filter(user=request.user, pk=link.pk).exists():
        return JsonResponse({"error": "This channel has been disconnected."}, status=403)
    return JsonResponse({**data, "channel_id": link.channel_id})
