
import os
from datetime import timedelta

from django.shortcuts import render
from django.db.models import Max, Count, Q
from django.core.paginator import Paginator
from django.contrib import messages
from django.utils import timezone
from django.db import transaction

from dotenv import load_dotenv
from googleapiclient.discovery import build

from api.models import (
    CollectionSnapshot,
    YouTubePost,
    Trend,
    TrendHistory,
    Prediction,
    EngagementMetric,
    SentimentAnalysis,
)

from api.trend_service import (
    update_trends_and_history,
    calculate_growth,
    calculate_momentum,
    determine_lifecycle,
)


# =========================================================
# LIVE YOUTUBE DATA COLLECTION
# =========================================================

def collect_live_youtube_data(*, collection_time=None):
    load_dotenv()

    api_key = os.getenv("YOUTUBE_API_KEY")

    if not api_key:
        raise Exception("YOUTUBE_API_KEY not found in .env")

    youtube = build(
        "youtube",
        "v3",
        developerKey=api_key
    )

    request = youtube.videos().list(
        part="snippet,statistics",
        chart="mostPopular",
        regionCode="IN",
        maxResults=50
    )

    response = request.execute()
    videos = response.get("items", [])

    # Same timestamp for this collection batch
    collection_time = collection_time or timezone.now()

    with transaction.atomic():
        return store_youtube_batch(videos, collection_time)


@transaction.atomic
def store_youtube_batch(videos, collection_time):
    from api.sentiment_service import analyze_sentiment

    # Keep the upstream order and store one observation per distinct ID.
    items = {item["id"]: item for item in videos}
    if not items:
        return 0, 0, 0
    fields = ["title", "channel_name", "description", "views", "likes",
              "comments_count", "video_url", "hashtags", "upload_date"]
    existing = set(YouTubePost.objects.filter(video_id__in=items).values_list("video_id", flat=True))
    posts = []
    for video_id, item in items.items():
        snippet = item.get("snippet", {})
        stats = item.get("statistics", {})
        posts.append(YouTubePost(
            video_id=video_id, title=snippet.get("title", ""),
            channel_name=snippet.get("channelTitle", ""), description=snippet.get("description", ""),
            views=int(stats.get("viewCount", 0)), likes=int(stats.get("likeCount", 0)),
            comments_count=int(stats.get("commentCount", 0)),
            video_url=f"https://www.youtube.com/watch?v={video_id}",
            hashtags=" ".join(snippet.get("tags", [])), upload_date=snippet.get("publishedAt"),
        ))
    YouTubePost.objects.bulk_create(posts, update_conflicts=True, unique_fields=["video_id"], update_fields=fields)
    new_videos = len(items) - len(existing)
    updated_videos = len(existing)
    observations, sentiments, metrics = {}, [], []
    for video in posts:
        statistics = items[video.video_id].get("statistics", {})
        observations[video.pk] = {
            "video_id": video.video_id, "title": video.title, "channel_name": video.channel_name,
            "views": video.views if "viewCount" in statistics else None,
            "likes": video.likes if "likeCount" in statistics else None,
            "comments_count": video.comments_count if "commentCount" in statistics else None,
        }
        text = f"{video.title} {video.description}"
        score, label = analyze_sentiment(text)
        sentiments.append(SentimentAnalysis(video=video, text=text[:5000],
                                             sentiment_score=score, sentiment_label=label))
        metrics.append(EngagementMetric(video=video, likes=video.likes, comments=video.comments_count,
            views=video.views, engagement_rate=(video.likes+video.comments_count)*100/max(1,video.views)))
    SentimentAnalysis.objects.bulk_create(sentiments, update_conflicts=True, unique_fields=["video"],
        update_fields=["text", "sentiment_score", "sentiment_label", "analyzed_date"])
    EngagementMetric.objects.bulk_create(metrics)

    if observations:
        batch = YouTubePost.objects.filter(pk__in=observations.keys())
        batch.update(collected_date=collection_time)
        CollectionSnapshot.objects.get_or_create(
            captured_at=collection_time,
            defaults={
                "videos": list(observations.values()),
                "previous": CollectionSnapshot.objects.filter(captured_at__lt=collection_time).only("pk").first(),
            },
        )
        # Existing trend history measures title mentions across the stored corpus.
        update_trends_and_history()
    return len(items), new_videos, updated_videos


# =========================================================
# TREND INTELLIGENCE
# =========================================================

def get_trend_intelligence():

    trend_results = []

    trends = Trend.objects.all().order_by("-frequency")[:20]

    for trend in trends:

        history = list(
            TrendHistory.objects.filter(
                trend=trend
            ).order_by("recorded_at")
        )

        previous_frequency = (
            history[-2].frequency
            if len(history) >= 2
            else None
        )

        growth_rate = (
            calculate_growth(
                trend.frequency,
                previous_frequency
            )
            if previous_frequency is not None
            else 0.0
        )

        momentum_index = calculate_momentum(growth_rate)

        lifecycle = determine_lifecycle(
            history,
            growth_rate
        )

        trend_results.append({
            "keyword": trend.keyword,
            "frequency": trend.frequency,
            "growth_rate": growth_rate,
            "momentum_index": momentum_index,
            "lifecycle": lifecycle,
            "viral_score": trend.viral_score or 0,
            "snapshots": len(history),
        })

    return trend_results


# =========================================================
# MAIN DASHBOARD
# =========================================================

def dashboard(request):

    # -----------------------------------------------------
    # Refresh Live YouTube Data
    # -----------------------------------------------------

    if request.method == "POST":

        try:

            count, new_videos, updated_videos = (
                collect_live_youtube_data()
            )

            messages.success(
                request,
                f"Live data updated successfully: "
                f"{count} videos fetched, "
                f"{new_videos} new, "
                f"{updated_videos} updated."
            )

        except Exception as e:

            messages.error(
                request,
                f"Unable to fetch live YouTube data: {e}"
            )

    # -----------------------------------------------------
    # Latest Collection
    # -----------------------------------------------------

    latest_collection = (
        YouTubePost.objects.aggregate(
            latest=Max("collected_date")
        )["latest"]
    )

    if latest_collection:

        recent_videos = list(
            YouTubePost.objects.filter(
                collected_date__gte=(
                    latest_collection - timedelta(minutes=5)
                )
            ).order_by("-views")
        )

    else:
        recent_videos = []

    # -----------------------------------------------------
    # Video Sentiment
    # -----------------------------------------------------

    for video in recent_videos:

        try:
            video.sentiment_label = video.sentiment.sentiment_label
            video.sentiment_score = video.sentiment.sentiment_score

        except SentimentAnalysis.DoesNotExist:
            video.sentiment_label = "neutral"
            video.sentiment_score = 0.0

    # -----------------------------------------------------
    # KPIs
    # -----------------------------------------------------

    total_videos = len(recent_videos)

    total_views = sum(video.views for video in recent_videos)
    total_likes = sum(video.likes for video in recent_videos)
    total_comments = sum(video.comments_count for video in recent_videos)

    # -----------------------------------------------------
    # Trending Keywords
    # -----------------------------------------------------

    trends = Trend.objects.all().order_by("-frequency")[:10]

    trends_labels = [trend.keyword for trend in trends]
    trends_data = [trend.frequency for trend in trends]

    # -----------------------------------------------------
    # Sentiment Statistics
    # -----------------------------------------------------

    sentiment_counts = (
        SentimentAnalysis.objects
        .values("sentiment_label")
        .annotate(count=Count("id"))
    )

    sentiment_data = {
        "positive": 0,
        "neutral": 0,
        "negative": 0,
    }

    for item in sentiment_counts:

        label = item["sentiment_label"]

        if label in sentiment_data:
            sentiment_data[label] = item["count"]

    sentiment_labels = ["Positive", "Neutral", "Negative"]

    sentiment_values = [
        sentiment_data["positive"],
        sentiment_data["neutral"],
        sentiment_data["negative"],
    ]

    # -----------------------------------------------------
    # Latest Prediction
    # -----------------------------------------------------

    latest_prediction = (
        Prediction.objects.order_by("-prediction_date").first()
    )

    # -----------------------------------------------------
    # AI Recommendations
    # -----------------------------------------------------

    recommendations = []

    for trend in trends:

        recommendations.append({
            "keyword": trend.keyword,
            "frequency": trend.frequency,
            "viral_score": trend.viral_score or 0,
            "growth_rate": trend.growth_rate or 0,
            "idea": f"Create a short-form video about {trend.keyword}",
        })

    # -----------------------------------------------------
    # Trend Intelligence
    # -----------------------------------------------------

    trend_intelligence = get_trend_intelligence()

    # -----------------------------------------------------
    # Render Dashboard
    # -----------------------------------------------------

    return render(
        request,
        "dashboard/dashboard.html",
        {
            "total_videos": total_videos,
            "total_views": total_views,
            "total_likes": total_likes,
            "total_comments": total_comments,

            "recent_videos": recent_videos,

            "trends_labels": trends_labels,
            "trends_data": trends_data,

            "sentiment_labels": sentiment_labels,
            "sentiment_values": sentiment_values,

            "latest_prediction": latest_prediction,
            "recommendations": recommendations,

            "trend_intelligence": trend_intelligence,
        }
    )


# =========================================================
# ANALYTICS PAGE
# =========================================================

def analytics(request):
    """Search dated public observations, with a direct link to each video's timeline."""
    query = request.GET.get("q", "").strip()[:120]
    metrics = EngagementMetric.objects.filter(video__isnull=False).select_related("video").only(
        "video__title", "video__video_id", "video__channel_name", "calculated_date",
        "views", "likes", "comments"
    )
    if query:
        metrics = metrics.filter(Q(video__title__icontains=query) | Q(video__channel_name__icontains=query))
    pages = Paginator(metrics.order_by("-calculated_date", "-pk"), 12)
    return render(request, "studio/archive.html", {
        "section": "discover", "q": query, "items": pages.get_page(request.GET.get("page")),
    })
