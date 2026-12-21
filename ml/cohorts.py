"""Point-in-time training rows for a specific YouTube India view-growth event."""
from bisect import bisect_left
from datetime import timedelta
from functools import lru_cache

from api.models import CollectionSnapshot


HORIZON = timedelta(hours=24)
TOLERANCE = timedelta(hours=6)
MIN_GAIN = 10_000
MULTIPLIER = 2


def nearest_capture(at, candidates):
    """Choose once per list, before checking which videos are still present."""
    target = at + HORIZON
    nearest = min(candidates, key=lambda pair: (abs(pair[0] - target), pair[0]), default=None)
    if nearest and abs(nearest[0] - target) <= TOLERANCE:
        return nearest
    return None, None


def growth_label(views, follow_time, future_views, min_gain=MIN_GAIN, multiplier=MULTIPLIER):
    if views is None:
        return "missing_baseline_count", None, None
    if follow_time is None:
        return "no_collection_in_window", None, None
    if future_views is None:
        return "missing_followup_count", None, None
    if future_views < views:
        return "counter_decreased", None, None
    gain = future_views - views
    return "labeled", gain, int(gain >= min_gain and future_views >= multiplier * views)


def growth_cohort(min_gain, multiplier):
    # Keep timestamps and IDs small. JSON payloads are loaded only for the selected pair.
    ordered = list(CollectionSnapshot.objects.order_by("captured_at").values_list("captured_at", "pk"))
    times = [at for at, _ in ordered]

    @lru_cache(maxsize=4)
    def observations(pk):
        return {v["video_id"]: v for v in CollectionSnapshot.objects.get(pk=pk).videos}

    for index, (at, pk) in enumerate(ordered):
        target = at + HORIZON
        boundary = bisect_left(times, target, lo=index + 1)
        neighbors = [j for j in (boundary - 1, boundary) if index < j < len(times)]
        follow_time, follow_pk = nearest_capture(at, (ordered[j] for j in neighbors))
        follow = observations(follow_pk) if follow_pk is not None else {}
        for key, video in observations(pk).items():
            views = video.get("views")
            future_views = follow.get(key, {}).get("views")
            status, gain, label = growth_label(views, follow_time, future_views, min_gain, multiplier)
            yield {"snapshot": pk, "as_of": at.isoformat(), "video_id": key,
                   "views": views, "likes": video.get("likes"), "comments": video.get("comments_count"),
                   "followup_at": follow_time.isoformat() if follow_time else None, "followup_views":future_views,
                   "view_gain": gain, "growth_event": label, "label_status": status}
