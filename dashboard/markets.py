"""Read-only country charts. Never mix current charts into the historical India archive."""
import os
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from http.client import HTTPException

from django.core.cache import cache
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET

from api.collection_signals import title_terms
from .channel_lookup import _allow_miss, _count, _items

COUNTRIES = {
    "IN": "India", "US": "United States", "GB": "United Kingdom", "AU": "Australia",
    "BD": "Bangladesh", "BR": "Brazil", "CA": "Canada", "EG": "Egypt", "FR": "France",
    "DE": "Germany", "ID": "Indonesia", "IT": "Italy", "JP": "Japan", "MX": "Mexico",
    "NP": "Nepal", "NZ": "New Zealand", "NG": "Nigeria", "PK": "Pakistan", "PH": "Philippines",
    "SA": "Saudi Arabia", "SG": "Singapore", "ZA": "South Africa", "KR": "South Korea",
    "ES": "Spain", "LK": "Sri Lanka", "TH": "Thailand", "TR": "Turkey",
    "AE": "United Arab Emirates", "VN": "Vietnam",
}
INTERNATIONAL = ("US", "GB", "BR", "JP", "KR")
MARKETS = {"international": "International", **COUNTRIES}


def _country(code):
    key = "yt-market-v1-" + code
    saved = cache.get(key)
    if saved is not None:
        return saved
    if not os.getenv("YOUTUBE_API_KEY") or not _allow_miss("yt-market-minute", 45, 60):
        return {}
    # Cache concurrent requests separately from per-channel searches and lookups.
    if not cache.add(key + "-loading", True, timeout=15):
        return cache.get(key + "-previous", {})
    try:
        items = _items("videos", part="snippet,statistics", chart="mostPopular", regionCode=code,
                       maxResults=50, fields="items(id,snippet(title,channelId,channelTitle,publishedAt),"
                                            "statistics(viewCount,likeCount,commentCount))")
        rows = []
        for item in items:
            info, stats = item["snippet"], item.get("statistics", {})
            video_id, channel_id = item["id"], info["channelId"]
            if not re.fullmatch(r"[\w-]{11}", video_id, re.ASCII) or not re.fullmatch(r"UC[\w-]{22}", channel_id, re.ASCII):
                continue
            published = datetime.fromisoformat(info["publishedAt"])
            rows.append({
                "video_id": video_id, "channel_id": channel_id, "title": info["title"],
                "channel_name": info["channelTitle"], "upload_date": timezone.localtime(published).isoformat(),
                "views": _count(stats, "viewCount"), "likes": _count(stats, "likeCount"),
                "comments_count": _count(stats, "commentCount"),
                "url": "https://www.youtube.com/watch?v=" + video_id,
            })
        if not rows:
            raise ValueError("Empty chart")
        result = {"rows": rows, "time": timezone.now()}
        cache.set(key, result, 1800)
        cache.set(key + "-previous", result, 10800)
        return result
    except (OSError, HTTPException, KeyError, ValueError, TypeError):
        fallback = cache.get(key + "-previous", {})
        cache.set(key, fallback, 90)
        return fallback
    finally:
        cache.delete(key + "-loading")


def chart(market):
    if market not in MARKETS:
        raise ValueError("Unknown chart")
    codes = INTERNATIONAL if market == "international" else (market,)
    if len(codes) == 1:
        parts = [_country(market)]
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
    return {"archive": rows, "summary": summary, "market": market, "market_name": MARKETS[market],
            "coverage": ", ".join(included), "partial": len(included) != len(codes), "pulse_history": []}


@require_GET
def channels(request):
    market = request.GET.get("market", "international")
    if market not in MARKETS:
        return JsonResponse({"error": "Choose a country from the list."}, status=400)
    data = chart(market)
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
