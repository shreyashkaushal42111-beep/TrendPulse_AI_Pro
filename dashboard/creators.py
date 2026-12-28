"""Creator-level charts built from public observations. No CSV reaches Django."""
from collections import defaultdict
from statistics import median

from django.db.models import Count, Sum
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_GET

from api.models import CollectionSnapshot, YouTubePost
from dashboard.markets import MARKETS, selected_market


def _current_url(request, view):
    # Preserve channel links bookmarked with the retired query parameter.
    params = request.GET.copy()
    params.pop("demo", None)
    return redirect(reverse(view, query=params))


@require_GET
def compare_channels(request):
    """Only show comparisons the visitor has chosen."""
    if "demo" in request.GET:
        return _current_url(request, "channel-compare")
    archive = {}
    recent = YouTubePost.objects.exclude(channel_name="").order_by(
        "-upload_date", "-pk"
    ).values("pk", "video_id", "title", "channel_name", "upload_date", "views", "likes", "comments_count")[:1500]
    for video in recent:
        name = video["channel_name"]
        rows = archive.setdefault(name, [])
        if len(rows) >= 20:
            continue
        rows.append({
            "date": timezone.localtime(video["upload_date"]).date().isoformat() if video["upload_date"] else "",
            "title": video["title"], "video_id": video["video_id"], "views": video["views"], "likes": video["likes"],
            "comments": video["comments_count"], "url": reverse("video-detail", args=[video["pk"]]),
        })
    ordered = sorted(archive.items(), key=lambda pair: (-len(pair[1]), pair[0].casefold()))
    return render(request, "studio/channel_compare.html", {
        "section": "channel-compare", "markets": MARKETS, "active_market":selected_market(request),
        "sample": [{"name": name, "rows": rows} for name, rows in ordered],
    })


def _sample_medians(videos):
    """Describe one list only, without treating a withheld counter as zero."""
    columns = defaultdict(list)
    for video in videos:
        for key, field in (("views", "views"), ("likes", "likes"), ("comments", "comments_count")):
            if video.get(field) is not None:
                columns[key].append(video[field])
        if video.get("views") and video.get("likes") is not None and video.get("comments_count") is not None:
            columns["rate"].append(100 * (video["likes"] + video["comments_count"]) / video["views"])
    return {key: {"median": median(values), "n": len(values)}
            for key, values in columns.items() if len(values) >= 5}


def _histories(ids):
    """Only send the requested videos' dated metrics, never entire snapshots."""
    histories = defaultdict(list)
    samples = CollectionSnapshot.objects.order_by("-captured_at").values_list(
        "captured_at", "videos"
    )[:24]
    for captured, videos in samples.iterator(chunk_size=4):
        reference = _sample_medians(videos)
        for video in videos:
            key = video.get("video_id")
            if key in ids:
                histories[key].append({
                    "time": timezone.localtime(captured).isoformat(),
                    "views": video.get("views"),
                    "likes": video.get("likes"),
                    "comments": video.get("comments_count"),
                    "reference": reference,
                })
    return histories


@require_GET
def creators(request):
    if "demo" in request.GET:
        return _current_url(request, "creators")
    channels = list(
        YouTubePost.objects.exclude(channel_name="").values("channel_name")
        .annotate(n=Count("pk"), reach=Sum("views"))
        .order_by("-n", "-reach", "channel_name")
    )
    chosen = request.GET.get("channel", "")
    names = {c["channel_name"] for c in channels}
    records = []
    if chosen in names:
        videos = list(
            YouTubePost.objects.filter(channel_name=chosen)
            .order_by("-upload_date", "-pk").only(
                "video_id", "title", "upload_date", "collected_date",
                "views", "likes", "comments_count"
            )[:500]
        )
        history = _histories({video.video_id for video in videos})
        for video in videos:
            series = list(reversed(history[video.video_id]))
            observed = timezone.localtime(video.collected_date).isoformat()
            # Old archive rows may predate the immutable capture format.
            # Preserve nulls when an API counter was withheld.
            counters = {"views": video.views, "likes": video.likes, "comments": video.comments_count}
            if series and series[-1]["time"] == observed:
                counters = {key: series[-1][key] for key in counters}
            reference = series[-1]["reference"] if series and series[-1]["time"] == observed else {}
            for point in series:
                point.pop("reference")
            records.append({
                "title": video.title, "date": timezone.localtime(video.upload_date).date().isoformat(),
                "observed": observed, "history": series,
                "url": reverse("video-detail", args=[video.pk]), "video_id": video.video_id,
                "reference": reference, **counters,
            })
    return render(request, "studio/creators.html", {
        "section": "creators", "markets": MARKETS, "active_market":selected_market(request),
        "channels": channels, "selected_channel": chosen,
        "records": records,
    })
