
import re
from django.db import transaction
from django.db.models import Count, OuterRef, Subquery

from api.models import YouTubePost, Trend, TrendHistory


STOPWORDS = {
    "this", "that", "with", "from", "have", "your",
    "will", "what", "when", "where", "which", "their",
    "there", "they", "them", "then", "than", "about",
    "into", "just", "like", "more", "some", "very",
    "were", "been", "being", "also", "only", "over",
    "under", "after", "before", "video", "shorts",
    "youtube", "official", "latest", "new", "how",
    "the", "and", "for", "are", "but", "not", "you",
    "all", "can", "was", "has", "his", "her", "its",
    "our", "out", "get", "got", "one", "two", "who",
    "why", "now", "day", "top"
}


def extract_keywords(videos=None):
    """Extract frequently occurring keywords from video titles."""

    keyword_counts = {}

    for video in videos if videos is not None else YouTubePost.objects.all():
        words = re.findall(
            r"[^\W_]+(?:[+#]+)?",
            video.title.lower()
        )

        for word in words:
            if len(word) < 3 or word in STOPWORDS:
                continue

            keyword_counts[word] = keyword_counts.get(word, 0) + 1

    return sorted(
        keyword_counts.items(),
        key=lambda item: item[1],
        reverse=True
    )


def calculate_growth(current_frequency, previous_frequency):
    """Calculate percentage growth between snapshots."""

    if previous_frequency is None:
        return 0.0

    if previous_frequency == 0:
        return 100.0 if current_frequency > 0 else 0.0

    return round(
        ((current_frequency - previous_frequency) / previous_frequency) * 100,
        2
    )


def calculate_momentum(growth_rate):
    """Calculate Trend Momentum Index between 0 and 100."""

    score = 50 + (growth_rate / 2)
    return round(max(0, min(100, score)), 2)


def determine_lifecycle(history, growth_rate):
    """Determine the current trend lifecycle."""

    if len(history) < 2:
        return "Emerging"

    if growth_rate >= 10:
        return "Rising"

    if growth_rate <= -10:
        return "Declining"

    if len(history) >= 3:
        older_frequency = history[-3].frequency
        previous_frequency = history[-2].frequency

        previous_growth = calculate_growth(
            previous_frequency,
            older_frequency
        )

        if previous_growth >= 10:
            return "Peak"

    return "Stable"


@transaction.atomic
def update_trends_and_history(videos=None):
    """Extract trends, calculate growth and save history."""

    counts = dict(extract_keywords(videos))
    history_rows = TrendHistory.objects.filter(trend_id=OuterRef("pk")).order_by("-recorded_at", "-pk")
    trends = {t.keyword: t for t in Trend.objects.annotate(
        last_frequency=Subquery(history_rows.values("frequency")[:1]),
        prior_frequency=Subquery(history_rows.values("frequency")[1:2]),
        prior_count=Count("history"),
    )}
    missing = sorted(set(list(counts)[:20]) - trends.keys())
    for t in Trend.objects.bulk_create([Trend(keyword=key) for key in missing]):
        t.last_frequency = t.prior_frequency = None
        t.prior_count = 0
        trends[t.keyword] = t

    results, records = [], []
    for keyword, trend in sorted(trends.items()):
        frequency = counts.get(keyword, 0)
        growth_rate = calculate_growth(frequency, trend.last_frequency)
        viral_score = min(100, frequency * 10)
        trend.frequency = frequency
        trend.growth_rate = growth_rate
        trend.viral_score = viral_score
        records.append(TrendHistory(trend=trend, frequency=frequency, viral_score=viral_score,
                                    sentiment_score=trend.sentiment_score))
        # Lifecycle needs only the last three counts, including this observation.
        history = [TrendHistory(frequency=value) for value in
                   (trend.prior_frequency, trend.last_frequency, frequency) if value is not None]
        momentum_index = calculate_momentum(growth_rate)
        lifecycle = determine_lifecycle(history, growth_rate)

        results.append({
            "keyword": keyword,
            "frequency": frequency,
            "growth_rate": growth_rate,
            "momentum_index": momentum_index,
            "lifecycle": lifecycle,
            "viral_score": viral_score,
            "snapshots": trend.prior_count + 1,
        })

    Trend.objects.bulk_update(list(trends.values()), ["frequency", "growth_rate", "viral_score"], batch_size=250)
    TrendHistory.objects.bulk_create(records)
    return results
