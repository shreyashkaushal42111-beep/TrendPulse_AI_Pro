"""Point-in-time training rows for a specific YouTube India view-growth event."""
from bisect import bisect_left
from datetime import timedelta
from functools import lru_cache

from api.models import CollectionSnapshot


def growth_cohort(min_gain, multiplier):
    # Keep timestamps and IDs small. JSON payloads are loaded only for the selected pair.
    ordered = list(CollectionSnapshot.objects.order_by("captured_at").values_list("captured_at", "pk"))
    times = [at for at, _ in ordered]

    @lru_cache(maxsize=4)
    def observations(pk):
        return {v["video_id"]: v for v in CollectionSnapshot.objects.get(pk=pk).videos}

    for index, (at, pk) in enumerate(ordered):
        target = at + timedelta(hours=24)
        boundary = bisect_left(times, target, lo=index + 1)
        neighbors = [j for j in (boundary - 1, boundary) if index < j < len(times)]
        nearest = min(neighbors, key=lambda j: abs(times[j] - target)) if neighbors else None
        follow_time = None
        follow = {}
        if nearest is not None and abs(times[nearest] - target) <= timedelta(hours=6):
            follow_time, follow_pk = ordered[nearest]
            follow = observations(follow_pk)
        for key, video in observations(pk).items():
            views = video.get("views")
            future_views = follow.get(key, {}).get("views")
            gain, label = None, None
            if views is None:
                status = "missing_baseline_count"
            elif follow_time is None:
                status = "no_collection_in_window"
            elif future_views is None:
                status = "missing_followup_count"
            elif future_views < views:
                status = "counter_decreased"
            else:
                status = "labeled"
                gain = future_views - views
                label = int(gain >= min_gain and future_views >= multiplier * views)
            yield {"snapshot": pk, "as_of": at.isoformat(), "video_id": key,
                   "views": views, "likes": video.get("likes"), "comments": video.get("comments_count"),
                   "followup_at": follow_time.isoformat() if follow_time else None, "followup_views":future_views,
                   "view_gain": gain, "growth_event": label, "label_status": status}
