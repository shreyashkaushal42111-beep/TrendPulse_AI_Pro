"""Walk-forward benchmark of keyword share in observed YouTube India lists."""
from bisect import bisect_left
from collections import Counter, deque
from datetime import timedelta
from functools import lru_cache
from unicodedata import normalize

import numpy as np

from api.collection_signals import title_terms
from api.models import CollectionSnapshot

HORIZONS = (6, 24)
WINDOW = 180
MIN_TRAIN = 6


def recent_collections():
    newest = CollectionSnapshot.objects.order_by("-pk").values_list("pk", flat=True).first()
    return _load_collections(newest) if newest is not None else ()


@lru_cache(maxsize=1)
def _load_collections(newest):
    # Snapshots are immutable. Keep just the timestamps, sample sizes and term counts.
    rows = CollectionSnapshot.objects.filter(pk__lte=newest).order_by("-captured_at").values_list(
        "captured_at", "videos", "pk"
    )[:WINDOW]
    samples = []
    for captured_at, videos, snapshot_id in rows.iterator(chunk_size=10):
        if videos:
            counts = Counter(term for video in videos for term in title_terms(video["title"]))
            samples.append((captured_at, len(videos), counts, snapshot_id))
    return tuple(reversed(samples))


def _future_index(times, origin, horizon, tolerance):
    target = times[origin] + horizon
    boundary = bisect_left(times, target, lo=origin + 1)
    candidates = [j for j in (boundary - 1, boundary) if origin < j < len(times)]
    nearest = min(candidates, key=lambda j: abs(times[j] - target), default=None)
    if nearest is not None and abs(times[nearest] - target) <= tolerance:
        return nearest
    return None


def topic_benchmark(keyword, hours, samples):
    if hours not in HORIZONS:
        raise ValueError("Choose a 6- or 24-hour horizon.")
    term = normalize("NFKC", keyword.strip()).casefold()
    times = [at for at, _, _, _ in samples]
    shares = [counts[term] / size for _, size, counts, _ in samples]
    horizon = timedelta(hours=hours)
    tolerance = horizon / 4
    # Regress the change in share on current share and recent pace. Inputs are
    # in percentage points, with an unpenalized intercept and unit ridge penalty.
    gram = np.diag([0.0, 1.0, 1.0])
    rhs = np.zeros(3)
    pending = deque()
    trained = eligible = matched = 0
    rows = []
    for i in range(1, len(times)):
        now = times[i]
        while pending and pending[0][0] <= now:
            _, features, change = pending.popleft()
            gram += np.outer(features, features)
            rhs += features * change
            trained += 1
        # Predict only topics observed at this origin. An absent topic at
        # follow-up is an observed zero when the list itself exists.
        if not shares[i] or now + horizon + tolerance > times[-1]:
            continue
        eligible += 1
        future = _future_index(times, i, horizon, tolerance)
        if future is None:
            continue
        matched += 1
        gap = (now - times[i-1]).total_seconds() / 3600
        current = 100 * shares[i]
        pace = float(np.clip(100 * (shares[i] - shares[i-1]) * hours / gap, -100, 100))
        features = np.array([1.0, current, pace])
        actual = 100 * shares[future]
        if trained >= MIN_TRAIN:
            prediction = float(np.clip(current + features @ np.linalg.solve(gram, rhs), 0, 100))
            rows.append({"origin": now, "observed": times[future], "prediction": prediction,
                         "origin_id": samples[i][3], "followup_id": samples[future][3],
                         "baseline": current, "actual": actual,
                         "regime": "Near six-hour cadence" if 4.5 <= gap <= 7.5 else "Other cadence"})
        pending.append((now + horizon + tolerance, features, actual - current))

    def summarize(subset):
        n = len(subset)
        return {"scored": n,
                "model_mae": sum(abs(r["prediction"] - r["actual"]) for r in subset) / n if n else None,
                "baseline_mae": sum(abs(r["baseline"] - r["actual"]) for r in subset) / n if n else None}

    return {"keyword": keyword, "hours": hours, "collections": len(samples),
            "start": times[0] if times else None, "end": times[-1] if times else None,
            "eligible": eligible, "matched": matched, "min_train": MIN_TRAIN,
            **summarize(rows), "regimes": [
                {"label": label, **summarize([r for r in rows if r["regime"] == label])}
                for label in ("Near six-hour cadence", "Other cadence")
            ], "observations": rows[::-1]}
