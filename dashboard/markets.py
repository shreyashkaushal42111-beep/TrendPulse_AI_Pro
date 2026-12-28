"""Read-only country charts. Never mix current charts into the historical India archive."""
import hashlib
import os
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from http.client import HTTPException
from time import sleep

from django.core.cache import cache
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET

from api.collection_signals import title_terms
from .channel_lookup import _allow_miss, _count, _items

from .countries import COUNTRIES
from .home import SHORT_TAG

INTERNATIONAL = ("US", "GB", "BR", "JP", "KR")
MARKETS = {"international": "International", **COUNTRIES}


def selected_market(request):
    if "chart_market" in request.session:
        return request.session["chart_market"]
    workspace = getattr(request.user, "workspace", None)
    return getattr(workspace, "home_market", "") or ""


def _video(item, code):
    info, stats = item["snippet"], item.get("statistics", {})
    video_id, channel_id = item["id"], info["channelId"]
    if not re.fullmatch(r"[\w-]{11}", video_id, re.ASCII) or not re.fullmatch(r"UC[\w-]{22}", channel_id, re.ASCII):
        return None
    details = item.get("contentDetails", {})
    restriction = details.get("regionRestriction", {})
    if code in restriction.get("blocked", []) or ("allowed" in restriction and code not in restriction["allowed"]):
        return None
    duration = re.fullmatch(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", details.get("duration", ""))
    seconds = sum(int(n or 0) * scale for n, scale in zip(duration.groups(), (3600, 60, 1))) if duration else None
    tagged = bool(SHORT_TAG.search(info["title"]) or SHORT_TAG.search(info.get("description", "")) or
                  any(tag.lower().lstrip("#") == "shorts" for tag in info.get("tags", [])))
    published = datetime.fromisoformat(info["publishedAt"])
    return {
        "video_id": video_id, "channel_id": channel_id, "title": info["title"],
        "channel_name": info["channelTitle"], "upload_date": timezone.localtime(published).isoformat(),
        "views": _count(stats, "viewCount"), "likes": _count(stats, "likeCount"),
        "comments_count": _count(stats, "commentCount"),
        "url": "https://www.youtube.com/watch?v=" + video_id,
        "short": tagged and seconds is not None and 0 < seconds <= 180,
    }


VIDEO_FIELDS = ("items(id,snippet(title,channelId,channelTitle,publishedAt,description,tags),"
                "contentDetails(duration,regionRestriction),statistics(viewCount,likeCount,commentCount))")
API_ERRORS = (OSError, HTTPException, KeyError, ValueError, TypeError)


def _wait_for_chart(key, lock):
    """On a cold cache, briefly share an in-flight request instead of showing an empty list."""
    for _ in range(70):
        value = cache.get(key)
        if value is not None:
            return value
        if not cache.get(lock):
            break
        sleep(0.1)
    return cache.get(key)


def _local_channels(code, rows):
    ids = list(dict.fromkeys(r["channel_id"] for r in rows))
    if not ids:
        return {}
    key = "local-profiles-" + code + "-" + hashlib.sha256(",".join(ids).encode()).hexdigest()
    profiles = cache.get(key)
    if profiles is None:
        items = _items("channels", part="snippet,contentDetails", id=",".join(ids), maxResults=50,
                       fields="items(id,snippet(country),contentDetails(relatedPlaylists(uploads)))")
        profiles = {c["id"]: c.get("contentDetails", {}).get("relatedPlaylists", {}).get("uploads")
                    for c in items if c.get("snippet", {}).get("country") == code and c["id"] in ids}
        cache.set(key, profiles, 3600)
    return profiles


def _recent_ids(playlist):
    try:
        clips = _items("playlistItems", part="contentDetails", playlistId=playlist, maxResults=10,
                       fields="items(contentDetails(videoId))")
        return [clip["contentDetails"]["videoId"] for clip in clips]
    except API_ERRORS:
        return []


def _shorts(code, rows, profiles):
    """Only inspect recent uploads of verified local channels on this country's chart."""
    cutoff = timezone.now() - timedelta(days=14)
    candidates = {r["video_id"]: r for r in rows if r["short"]}
    # The channels endpoint can return profiles in a different order from the chart.
    playlists = list(dict.fromkeys(p for r in rows if (p := profiles.get(r["channel_id"]))))[:10]
    if playlists:
        key = "market-clips-" + code + "-" + hashlib.sha256(",".join(playlists).encode()).hexdigest()
        saved = cache.get(key)
        if saved is None and not cache.add(key+"-lock", True, 40):
            saved = _wait_for_chart(key, key+"-lock") or []
        elif saved is None:
            try:
                saved = []
                if _allow_miss("regional-shorts-hour", 20, 3600):
                    with ThreadPoolExecutor(max_workers=5) as pool:
                        clips = pool.map(_recent_ids, playlists)
                        ids = list(dict.fromkeys(v for group in clips for v in group))
                    for i in range(0, len(ids), 50):
                        videos = _items("videos", part="snippet,contentDetails,statistics",
                                        id=",".join(ids[i:i+50]), fields=VIDEO_FIELDS)
                        for item in videos:
                            row = _video(item, code)
                            if row and row["short"] and row["channel_id"] in profiles:
                                saved.append(row)
                cache.set(key, saved, 3600 if saved else 300)
            except API_ERRORS:
                cache.set(key, [], 120)
            finally:
                cache.delete(key+"-lock")
        for row in saved or []:
            if row["channel_id"] in profiles:
                candidates.setdefault(row["video_id"], row)
    # Only chart entries have a regional position. Keep other uploads unranked.
    recent = [r for r in candidates.values() if datetime.fromisoformat(r["upload_date"]) >= cutoff]
    recent.sort(key=lambda r: datetime.fromisoformat(r["upload_date"]), reverse=True)
    ordered = sorted(recent, key=lambda r: r.get("chart_rank", float("inf")))
    return [{**r, "published": datetime.fromisoformat(r["upload_date"])} for r in ordered]


def _country(code):
    key = "yt-market-v3-" + code
    saved = cache.get(key)
    if saved is not None:
        return saved
    if not os.getenv("YOUTUBE_API_KEY"):
        return {}
    # Cache concurrent requests separately from per-channel searches and lookups.
    if not cache.add(key + "-loading", True, timeout=15):
        return cache.get(key + "-previous") or _wait_for_chart(key, key + "-loading") or {}
    try:
        if not _allow_miss("yt-market-minute", 45, 60):
            return cache.get(key + "-previous", {})
        items = _items("videos", part="snippet,contentDetails,statistics", chart="mostPopular", regionCode=code,
                       maxResults=50, fields=VIDEO_FIELDS)
        # Preserve original positions across region, channel and format filters.
        rows = [{**row, "chart_rank": position} for position, item in enumerate(items, 1)
                if (row := _video(item, code))]
        if not rows:
            raise ValueError("Empty chart")
        result = {"rows": rows, "time": timezone.now()}
        cache.set(key, result, 1800)
        cache.set(key + "-previous", result, 10800)
        return result
    except API_ERRORS:
        fallback = cache.get(key + "-previous", {})
        cache.set(key, fallback, 90)
        return fallback
    finally:
        cache.delete(key + "-loading")


def chart(market, *, shorts=False, browse=False):
    if market not in MARKETS:
        raise ValueError("Unknown chart")
    codes = INTERNATIONAL if market == "international" else (market,)
    if len(codes) == 1:
        part = _country(market)
        parts = [part]
        if part:
            try:
                profiles = _local_channels(market, part["rows"])
                local = [r for r in part["rows"] if r["channel_id"] in profiles]
                if shorts:
                    local = _shorts(market, local, profiles)
                elif not browse:
                    local = [r for r in local if not r["short"]]
                parts = [{**part, "rows": local}]
            except API_ERRORS:
                parts = [{}]
    else:
        with ThreadPoolExecutor(max_workers=len(codes)) as pool:
            parts = list(pool.map(_country, codes))
    included = [COUNTRIES[code] for code, part in zip(codes, parts) if part]
    unique = {}
    names = {}
    # Interleave by chart position so the first country never fills the whole list.
    for pos in range(max((len(part.get("rows", [])) for part in parts), default=0)):
        for part in parts:
            if pos >= len(part.get("rows", [])):
                continue
            row = part["rows"][pos]
            unique.setdefault(row["video_id"], row)
            names.setdefault(row["channel_name"], set()).add(row["channel_id"])
    rows = []
    for pk, item in enumerate(unique.values(), 1):
        name = item["channel_name"]
        if len(names[name]) > 1:
            name += " · " + item["channel_id"]
        rows.append({**item, "pk": pk, "words": sorted(title_terms(item["title"])), "channel_name": name})
    summary = {"count": len(rows), "latest": min((p["time"] for p in parts if p), default=None)}
    return {"archive": rows, "summary": summary, "market": market, "market_name": MARKETS[market]+(" · Shorts" if shorts else ""),
            "local_market": market in COUNTRIES, "shorts_view":shorts, "country_name":MARKETS[market],
            "coverage": ", ".join(included), "partial": len(included) != len(codes), "pulse_history": []}


@require_GET
def channels(request):
    market = request.GET.get("market", "international")
    if market not in MARKETS:
        return JsonResponse({"error": "Choose a country from the list."}, status=400)
    if request.GET.get("choose") == "1":
        request.session["chart_market"] = market
    data = chart(market, browse=True)
    items = {}
    for row in data["archive"]:
        channel_id = row["channel_id"]
        items.setdefault(channel_id, {"id": channel_id, "name": row["channel_name"], "videos": []})
        videos = items[channel_id]["videos"]
        if len(videos) < 3:
            videos.append({"id": row["video_id"], "title": row["title"]})
    if not items:
        return JsonResponse({"error": "This chart is unavailable. Search for a channel by name or try another country."}, status=503)
    return JsonResponse({"items": list(items.values()), "coverage": data["coverage"], "partial": data["partial"]})
