"""Compact public data for the overview, independent of private research."""

from collections import Counter
from functools import lru_cache

from django.utils import timezone

from api.collection_signals import title_terms
from api.models import CollectionSnapshot


@lru_cache(maxsize=1)
def _latest_counts(latest_id):
    # A collection is immutable. A new capture invalidates this worker's cache.
    snapshots = CollectionSnapshot.objects.filter(pk__lte=latest_id).order_by(
        "-captured_at"
    ).values_list("pk", "captured_at", "videos")[:24]
    series = []
    for pk, captured, videos in snapshots.iterator(chunk_size=4):
        if not videos:
            continue
        titles = [(video.get("video_id"), title_terms(video["title"])) for video in videos]
        counts = Counter(term for _, words in titles for term in words)
        series.append((pk, captured, len(videos), counts, titles))
    return tuple(reversed(series))


def keyword_history(archive):
    if not archive:
        return []
    latest_id = CollectionSnapshot.objects.order_by("-pk").values_list("pk", flat=True).first()
    if latest_id is None:
        return []
    terms = {word for row in archive for word in row["words"]}
    video_ids = {row["video_id"]: row["pk"] for row in archive if row.get("video_id")}
    history = []
    for pk, captured, size, counts, titles in _latest_counts(latest_id):
        # A list can contain videos outside the 300-row report. Preserve its true
        # denominator while linking only the public rows available for filtering.
        matches = {}
        for video_id, words in titles:
            if video_id in video_ids:
                for word in words & terms:
                    matches.setdefault(word, []).append(video_ids[video_id])
        history.append({
            "id": pk,
            "label": timezone.localtime(captured).strftime("%d %b · %H:%M %Z"),
            "size": size,
            "counts": {word: n for word, n in counts.items() if word in terms},
            "matches": matches,
        })
    return history
