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
        counts = Counter(
            term for video in videos for term in title_terms(video["title"])
        )
        series.append((pk, captured, len(videos), counts))
    return tuple(reversed(series))


def keyword_history(archive):
    if not archive:
        return []
    latest_id = CollectionSnapshot.objects.order_by("-pk").values_list("pk", flat=True).first()
    if latest_id is None:
        return []
    terms = {word for row in archive for word in row["words"]}
    return [
        {
            "id": pk,
            "label": timezone.localtime(captured).strftime("%d %b · %H:%M %Z"),
            "size": size,
            "counts": {word: n for word, n in counts.items() if word in terms},
        }
        for pk, captured, size, counts in _latest_counts(latest_id)
    ]
