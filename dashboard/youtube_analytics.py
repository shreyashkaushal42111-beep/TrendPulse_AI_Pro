"""Private country rankings from the owner's YouTube Analytics reports."""
import re
from collections import Counter
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.http import JsonResponse
from django.shortcuts import render
from django.views.decorators.cache import never_cache
from django.views.decorators.debug import sensitive_variables
from django.views.decorators.http import require_GET, require_POST

from .countries import COUNTRIES
from .markets import selected_market
from .models import YouTubeConnection
from .youtube_oauth import DATA, Expired, UNAVAILABLE, YouTubeError, access_token, configured, google

REPORTS = "https://youtubeanalytics.googleapis.com/v2/reports"
FORMATS = {"VIDEO_ON_DEMAND": "Videos", "SHORTS": "Shorts"}


@never_cache
@require_GET
def mine(request):
    link = None
    if request.user.is_authenticated:
        link = YouTubeConnection.objects.filter(user=request.user).defer("credentials").first()
    market = selected_market(request)
    return render(request, "studio/youtube_mine.html", {
        "section": "my-youtube", "link": link, "configured": configured(), "countries": COUNTRIES,
        "market": market if market in COUNTRIES else "",
    })


def records(payload, dimension):
    headers = [h["name"] for h in payload.get("columnHeaders", [])]
    if not {dimension, "creatorContentType", "views"}.issubset(headers):
        raise YouTubeError(UNAVAILABLE)
    for values in payload.get("rows") or []:
        if len(values) != len(headers):
            raise YouTubeError(UNAVAILABLE)
        row = dict(zip(headers, values))
        kind = FORMATS.get(row["creatorContentType"])
        count = row["views"]
        if kind and isinstance(count, int) and 0 <= count < 2**53:
            yield row[dimension], kind, count


@sensitive_variables("token")
def rankings(link, token, country, days):
    # YouTube Analytics reports calendar days in Pacific time. Latest days may be delayed.
    end = datetime.now(ZoneInfo("America/Los_Angeles")).date() - timedelta(days=1)
    start = end - timedelta(days=days - 1)
    params = {"ids": "channel==" + link.channel_id, "startDate": start.isoformat(),
              "endDate": end.isoformat(), "metrics": "views"}
    geography = google(REPORTS, token=token, params={**params, "dimensions": "country,creatorContentType"})
    by_country = {}
    for code, kind, count in records(geography, "country"):
        if code in COUNTRIES:
            by_country.setdefault(code, Counter())[kind] += count
    countries = [{"code": code, "name": COUNTRIES[code], "Videos": values.get("Videos"), "Shorts": values.get("Shorts")}
                 for code, values in by_country.items()]
    countries.sort(key=lambda c: (c["Videos"] or 0) + (c["Shorts"] or 0), reverse=True)
    if not country and countries:
        country = countries[0]["code"]
    report = {"country": country, "countries": countries, "rows": [], "limited": False,
              "start": start.isoformat(), "end": end.isoformat()}
    if not country:
        return report
    data = google(REPORTS, token=token, params={
        **params, "dimensions": "video,creatorContentType", "filters": "country==" + country,
        "sort": "-views", "maxResults": 200,
    })
    report["limited"] = len(data.get("rows") or []) >= 200
    counts = Counter()
    for video, kind, count in records(data, "video"):
        if isinstance(video, str) and re.fullmatch(r"[\w-]{11}", video, re.ASCII):
            counts[video, kind] += count
    ids = list(dict.fromkeys(video for video, _ in counts))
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
                       "kind": kind, "views": count} for (video, kind), count in counts.items()]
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
    link = YouTubeConnection.objects.filter(user=request.user).first()
    if not configured() or not link:
        return JsonResponse({"error": "Connect your channel to see its rankings."}, status=403)
    try:
        try:
            data = rankings(link, access_token(link), country, int(days))
        except Expired:
            data = rankings(link, access_token(link, force=True), country, int(days))
    except YouTubeError as exc:
        return JsonResponse({"error": str(exc)}, status=502)
    if not YouTubeConnection.objects.filter(user=request.user, pk=link.pk).exists():
        return JsonResponse({"error": "This channel has been disconnected."}, status=403)
    return JsonResponse(data)
