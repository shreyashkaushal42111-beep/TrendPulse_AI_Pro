"""Observed view growth in a single YouTube India baseline collection."""
from collections import Counter
from urllib.parse import urlencode

from django.urls import reverse
from django.utils import timezone

from api.models import CollectionSnapshot
from ml.cohorts import HORIZON, MIN_GAIN, MULTIPLIER, TOLERANCE, growth_label, nearest_capture

REASONS = {
    "pending": "Window still open",
    "missing_baseline_count": "Baseline views unavailable",
    "no_collection_in_window": "No collection in the window",
    "absent": "Absent from the follow-up list",
    "missing_followup_count": "Follow-up views unavailable",
    "counter_decreased": "View counter decreased",
    "met": "Met both thresholds",
    "below": "Below threshold",
}


def _videos(snapshot):
    return {v["video_id"]: v for v in snapshot.videos} if snapshot else {}


def _counts(row):
    value = row.get("views")
    return value if type(value) is int and value >= 0 else None


def _row(video, follow, later, closed):
    key = video["video_id"]
    before = _counts(video)
    after = _counts(later.get(key, {}))
    status, gain, event = growth_label(before, follow, after)
    if not closed:
        status = "pending"
    elif status == "missing_followup_count" and key not in later:
        status = "absent"
    elif status == "labeled":
        status = "met" if event else "below"
    return {
        "video_id": key, "title": video["title"], "channel": video.get("channel_name", ""),
        "url": "https://www.youtube.com/watch?" + urlencode({"v": key}),
        "views": before, "followup_views": after, "view_gain": gain, "growth_event": event,
        "status": status, "reason": REASONS[status],
    }


def growth_report(snapshot_id=None):
    """Default to the latest closed window, even if that window lacks evidence."""
    now = timezone.now()
    snapshots = CollectionSnapshot.objects.filter(captured_at__lte=now)
    if snapshot_id is not None:
        baseline = snapshots.filter(pk=snapshot_id).first()
    else:
        baseline = snapshots.filter(captured_at__lte=now - HORIZON - TOLERANCE).first()
        if baseline is None:
            baseline = snapshots.order_by("captured_at").first()
    if baseline is None:
        return None

    at = baseline.captured_at
    target = at + HORIZON
    closes = target + TOLERANCE
    closed = now >= closes
    follow_at = follow_id = None
    if closed:
        candidates = snapshots.filter(captured_at__range=(target - TOLERANCE, closes))
        follow_at, follow_id = nearest_capture(at, candidates.values_list("captured_at", "pk"))
    follow = snapshots.get(pk=follow_id) if follow_id else None
    videos, later = _videos(baseline), _videos(follow)
    rows = [_row(v, follow_at, later, closed) for v in videos.values()]
    rows.sort(key=lambda r: (r["view_gain"] is None, -(r["view_gain"] or 0), r["video_id"]))
    counts = Counter(r["status"] for r in rows)
    measured = counts["met"] + counts["below"]
    total = len(rows)
    return {
        "snapshot": baseline.pk, "as_of": at.isoformat(), "closes_at": closes.isoformat(),
        "closed": closed, "followup": follow_id,
        "followup_at": follow_at.isoformat() if follow_at else None,
        "elapsed_hours": round((follow_at - at).total_seconds() / 3600, 2) if follow_at else None,
        "followup_size": len(later) if follow else None,
        "total": total, "measured": measured, "met": counts["met"], "below": counts["below"],
        "unknown": total - measured if closed else None,
        "coverage_pct": round(100 * measured / total, 1) if total and closed else None,
        "min_gain": MIN_GAIN, "multiplier": MULTIPLIER,
        "statuses": [{"status": k, "reason": REASONS[k], "count": n} for k, n in sorted(counts.items())],
        "rows": rows,
    }


def report_url(report, video_id=None):
    params = {"snapshot": report["snapshot"]}
    if report["closed"]:
        params["followup"] = report["followup"] or "none"
    if video_id:
        params["video"] = video_id
    return reverse("growth-outcomes") + "?" + urlencode(params)


def pin_video_counts(sources, collected_at):
    """Resolve only the retrieved videos against their exact capture, never a newer list."""
    times = {collected_at[s["id"]] for s in sources}
    snapshots = CollectionSnapshot.objects.filter(captured_at__in=times).only("pk", "captured_at", "videos")
    captures = {snap.captured_at: (snap.pk, _videos(snap)) for snap in snapshots}
    for source in sources:
        key = source["id"]
        when = collected_at[key]
        source["observed"] = when.isoformat()
        if when in captures:
            pk, videos = captures[when]
            if key in videos:
                observed = videos[key]
                source.update(views=observed.get("views"), likes=observed.get("likes"),
                              comments=observed.get("comments_count"), snapshot_id=pk)
                source["growth_url"] = reverse("growth-outcomes") + "?" + urlencode({"snapshot": pk, "video": key})
        fields = []
        for name in ("views", "likes", "comments"):
            count = source[name]
            fields.append(f"{count:,} {name}" if count is not None else f"{name} unavailable")
        source["fact"] = ", ".join(fields) + "."
        if source["text_tone"]:
            source["fact"] += f" Title/description sentiment: {source['text_tone']}."
