"""Read public metadata without mutating the scheduled India collection."""
import hashlib
import json
import os
import re
import unicodedata
from http.client import HTTPException
from urllib.parse import unquote, urlencode, urlsplit
from urllib.request import Request, urlopen

from django.core.cache import cache
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_POST


def channel_selector(value):
    """Extract a handle or channel ID. A submitted URL is never requested."""
    value = value.strip()
    if not value or len(value) > 300:
        return None
    if "/" in value:
        parsed = urlsplit(value if "://" in value else "https://" + value)
        if parsed.scheme not in ("http", "https") or parsed.netloc.lower() not in (
                "youtube.com", "www.youtube.com", "m.youtube.com"):
            return None
        parts = unquote(parsed.path).strip("/").split("/")
        if parts[0] == "channel" and len(parts) >= 2:
            return {"id": parts[1]} if re.fullmatch(r"UC[\w-]{22}", parts[1], re.ASCII) else None
        if not parts[0].startswith("@"):
            return None
        value = parts[0]
    if re.fullmatch(r"UC[\w-]{22}", value, re.ASCII):
        return {"id": value}
    handle = unicodedata.normalize("NFC", value.removeprefix("@"))
    if not 1 <= len(handle) <= 64 or any(
        unicodedata.category(ch)[0] not in "LMN" and ch not in "._-·" for ch in handle
    ):
        return None
    return {"forHandle": handle}


def _items(resource, **params):
    # The API key stays on the server and out of URLs and access logs.
    url = "https://www.googleapis.com/youtube/v3/" + resource + "?" + urlencode(params)
    req = Request(url, headers={"X-Goog-Api-Key": os.environ["YOUTUBE_API_KEY"]})
    with urlopen(req, timeout=7) as response:
        return json.load(response).get("items", [])


def _count(stats, key):
    raw = stats.get(key)
    return int(raw) if raw is not None and str(raw).isdecimal() else None


def channel_data(selector):
    channels = _items("channels", part="snippet,contentDetails,statistics", **selector)
    if not channels:
        return None
    channel = channels[0]
    playlist = channel["contentDetails"]["relatedPlaylists"]["uploads"]
    items = _items("playlistItems", playlistId=playlist, part="contentDetails", maxResults=20)
    ids = [item["contentDetails"]["videoId"] for item in items]
    if not ids:
        return None
    videos = _items("videos", part="snippet,statistics", id=",".join(ids))
    rows = []
    for video in videos:
        snippet, stats = video["snippet"], video.get("statistics", {})
        if snippet.get("channelId") != channel["id"] or snippet.get("liveBroadcastContent") == "upcoming":
            continue
        rows.append({
            "title": snippet["title"], "date": snippet["publishedAt"][:10],
            "views": _count(stats, "viewCount"), "likes": _count(stats, "likeCount"),
            "comments": _count(stats, "commentCount"), "history": [],
            "url": "https://www.youtube.com/watch?" + urlencode({"v": video["id"]}),
        })
    if not rows:
        return None
    stats = channel.get("statistics", {})
    profile = channel["snippet"]
    handle = profile.get("customUrl", "")
    if not handle.startswith("@"):
        handle = "@" + selector["forHandle"] if selector.get("forHandle") else ""
    return {
        "name": profile["title"], "rows": sorted(rows, key=lambda r:r["date"], reverse=True),
        "publicChannel": {
            "url": "https://www.youtube.com/channel/" + channel["id"],
            "handle": handle,
            "created": profile.get("publishedAt", "")[:10],
            "description": profile.get("description", "")[:1000],
            "subscribers": None if stats.get("hiddenSubscriberCount") else _count(stats, "subscriberCount"),
            "videos": _count(stats, "videoCount"), "views": _count(stats, "viewCount"),
            "observed": timezone.localtime().isoformat(),
        },
    }


@never_cache
@require_POST
def lookup(request):
    if not os.getenv("YOUTUBE_API_KEY"):
        return JsonResponse({"error": "Public lookup is unavailable. Choose a recorded channel or a Studio CSV."}, status=503)
    try:
        selector = channel_selector(request.POST.get("creator", ""))
    except ValueError:
        selector = None
    if not selector:
        return JsonResponse({"error": "Enter a YouTube @handle or a youtube.com/@handle link."}, status=400)
    key = "yt-public-profile-" + hashlib.sha256(urlencode(selector).encode()).hexdigest()
    data = cache.get(key)
    if data is None:
        # Limit anonymous cache misses per cache backend (per worker by default).
        # This protects the quota used by the scheduled refresh as well.
        budget = "yt-lookup-hour-" + timezone.now().strftime("%Y%m%d%H")
        cache.add(budget, 0, timeout=3700)
        try:
            requests = cache.incr(budget)
        except ValueError:
            requests = 13
        if requests > 12:
            return JsonResponse({"error": "Hourly lookup limit reached. Try a recorded channel or open your own Studio CSV."}, status=429)
        try:
            data = channel_data(selector)
        except (OSError, HTTPException, ValueError, KeyError, TypeError, IndexError):
            return JsonResponse({"error": "YouTube is unavailable right now. Try again later or use a Studio CSV."}, status=502)
        cache.set(key, data or {}, timeout=900 if data else 120)
    if not data:
        return JsonResponse({"error": "No public uploads found. Check the @handle or open a Studio CSV."}, status=404)
    return JsonResponse(data)
