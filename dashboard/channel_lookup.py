"""Read public metadata without mutating the scheduled India collection."""
import hashlib
import json
import os
import re
import unicodedata
from html import unescape
from http.client import HTTPException
from urllib.error import HTTPError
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


def _photo(snippet):
    thumbnails = snippet.get("thumbnails") or {}
    for size in ("default", "medium"):
        url = thumbnails.get(size, {}).get("url", "")
        if re.fullmatch(r"https://(?:[\w-]+\.)*(?:ggpht\.com|googleusercontent\.com|ytimg\.com)/[^\s]+", url):
            return url
    return ""


def _search_channels(query):
    # Preserve YouTube's relevance order. Display names are not unique.
    results = _items("search", part="snippet", type="channel", q=query, maxResults=7)
    matches = {}
    for result in results:
        channel_id = result.get("id", {}).get("channelId", "")
        if re.fullmatch(r"UC[\w-]{22}", channel_id, re.ASCII):
            matches.setdefault(channel_id, result.get("snippet", {}))
    return _channel_options(matches)


def _recorded_channels(name):
    # An archive label may refer to several uploaders. Only look up IDs
    # already in the collection, never video IDs supplied by a search client.
    from api.models import YouTubePost

    ids = list(YouTubePost.objects.filter(channel_name=name).order_by("-upload_date", "-pk")
               .values_list("video_id", flat=True)[:50])
    if not ids:
        return []
    videos = _items("videos", part="snippet", id=",".join(ids),
                    fields="items(snippet(channelId,channelTitle))")
    matches = {}
    for video in videos:
        snippet = video.get("snippet", {})
        channel_id = snippet.get("channelId", "")
        if re.fullmatch(r"UC[\w-]{22}", channel_id, re.ASCII):
            matches.setdefault(channel_id, {"title": snippet.get("channelTitle", "")})
    return _channel_options(matches)


def _channel_options(matches):
    if not matches:
        return []
    try:
        profiles = _items("channels", part="snippet,statistics", id=",".join(matches),
                          maxResults=len(matches))
    except (OSError, HTTPException, ValueError, KeyError, TypeError):
        # A missing statistics response should not discard usable search results.
        profiles = []
    by_id = {p["id"]: p for p in profiles if p.get("id") in matches}
    options = []
    for channel_id, snippet in matches.items():
        profile = by_id.get(channel_id, {})
        info, stats = profile.get("snippet", {}), profile.get("statistics", {})
        title = unescape(snippet.get("title", "")) or info.get("title")
        if not title:
            continue
        handle = info.get("customUrl", "")
        options.append({
            "id": channel_id,
            "name": title,
            "handle": handle if handle.startswith("@") else "",
            "thumbnail": _photo(snippet) or _photo(info),
            "created": (info.get("publishedAt") or snippet.get("publishedAt", ""))[:10],
            "country": info.get("country", ""),
            "description": unescape(snippet.get("description") or info.get("description", "")[:180]),
            "subscribers": None if stats.get("hiddenSubscriberCount") else _count(stats, "subscriberCount"),
            "videos": _count(stats, "videoCount"),
        })
    return options


def _allow_miss(bucket, limit, timeout):
    cache.add(bucket, 0, timeout=timeout)
    try:
        return cache.incr(bucket) <= limit
    except ValueError:
        return False


@never_cache
@require_POST
def search(request):
    """Suggest public channels only. Analysis is a separate, explicit ID lookup."""
    recorded = request.POST.get("source") == "recorded"
    query = request.POST.get("q", "")
    if not recorded:
        query = unicodedata.normalize("NFC", " ".join(query.split())).lstrip("@").strip()
    if (not 1 <= len(query) <= (255 if recorded else 100) or "://" in query or not any(c.isalnum() for c in query)
            or any(unicodedata.category(c) == "Cc" for c in query)):
        return JsonResponse({"error": "Enter part of a channel name, up to 100 characters."}, status=400)
    unavailable = "Name search is unavailable. Try an @handle, channel link or the India archive."
    if not os.getenv("YOUTUBE_API_KEY"):
        return JsonResponse({"error": unavailable}, status=503)
    bucket = "yt-recorded" if recorded else "yt-search"
    term = query if recorded else query.casefold()
    key = bucket + "-" + hashlib.sha256(term.encode()).hexdigest()
    items = cache.get(key)
    if items is not None:
        return JsonResponse({"items": items})
    # Autocomplete must not exhaust the separate allowance for opening dashboards.
    if cache.get(bucket+"-paused") or not _allow_miss(bucket+"-minute", 15, 60):
        return JsonResponse({"error": "Name search is busy. Try later or use an @handle or channel link."}, status=429)
    try:
        items = _recorded_channels(query) if recorded else _search_channels(query)
    except HTTPError as exc:
        if exc.code in (403, 429):
            cache.set(bucket+"-paused", True, 300)
            return JsonResponse({"error": "YouTube search is temporarily limited. Use an @handle or channel link."}, status=429)
        return JsonResponse({"error": unavailable}, status=502)
    except (OSError, HTTPException, ValueError, KeyError, TypeError, IndexError):
        return JsonResponse({"error": unavailable}, status=502)
    cache.set(key, items, timeout=3600 if items else 120)
    return JsonResponse({"items": items})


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
            "thumbnail": _photo(profile),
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
        if not _allow_miss(budget, 12, 3700):
            return JsonResponse({"error": "Hourly lookup limit reached. Try a recorded channel or open your own Studio CSV."}, status=429)
        try:
            data = channel_data(selector)
        except (OSError, HTTPException, ValueError, KeyError, TypeError, IndexError):
            return JsonResponse({"error": "YouTube is unavailable right now. Try again later or use a Studio CSV."}, status=502)
        cache.set(key, data or {}, timeout=900 if data else 120)
    if not data:
        return JsonResponse({"error": "No public uploads found. Check the @handle or open a Studio CSV."}, status=404)
    return JsonResponse(data)
