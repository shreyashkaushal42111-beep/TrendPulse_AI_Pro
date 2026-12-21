import os
from datetime import timedelta

from django.shortcuts import render
from django.db.models import Max, Count
from django.contrib import messages

from dotenv import load_dotenv
from googleapiclient.discovery import build

from api.models import (
    YouTubePost,
    Trend,
    Prediction,
    EngagementMetric,
    SentimentAnalysis,
    Topic,
)


# =========================================================
# LIVE YOUTUBE DATA COLLECTION
# =========================================================

def collect_live_youtube_data():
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

    new_videos = 0
    updated_videos = 0

    for item in videos:

        video_id = item["id"]

        snippet = item.get("snippet", {})
        statistics = item.get("statistics", {})

        title = snippet.get("title", "")
        channel_name = snippet.get("channelTitle", "")
        description = snippet.get("description", "")
        published_at = snippet.get("publishedAt")

        views = int(
            statistics.get("viewCount", 0)
        )

        likes = int(
            statistics.get("likeCount", 0)
        )

        comments_count = int(
            statistics.get("commentCount", 0)
        )

        video_url = (
            "https://www.youtube.com/watch?v="
            + video_id
        )

        tags = snippet.get("tags", [])

        hashtags = " ".join(tags)

        video, created = YouTubePost.objects.update_or_create(
            video_id=video_id,
            defaults={
                "title": title,
                "channel_name": channel_name,
                "description": description,
                "views": views,
                "likes": likes,
                "comments_count": comments_count,
                "video_url": video_url,
                "hashtags": hashtags,
                "upload_date": published_at,
            }
        )

        if created:
            new_videos += 1
        else:
            updated_videos += 1

    return (
        len(videos),
        new_videos,
        updated_videos
    )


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
    # Find Latest Collection
    # -----------------------------------------------------

    latest_collection = (
        YouTubePost.objects.aggregate(
            latest=Max("collected_date")
        )["latest"]
    )

    # -----------------------------------------------------
    # Current Live Videos
    # -----------------------------------------------------

    if latest_collection:

        recent_videos = list(
            YouTubePost.objects.filter(
                collected_date__gte=(
                    latest_collection
                    - timedelta(minutes=5)
                )
            ).order_by("-views")
        )

    else:

        recent_videos = []

    # -----------------------------------------------------
    # Attach Per-Video Sentiment
    # -----------------------------------------------------

    for video in recent_videos:

        try:

            video.sentiment_label = (
                video.sentiment.sentiment_label
            )

            video.sentiment_score = (
                video.sentiment.sentiment_score
            )

        except SentimentAnalysis.DoesNotExist:

            video.sentiment_label = "neutral"
            video.sentiment_score = 0.0

    # -----------------------------------------------------
    # Dashboard KPIs
    # -----------------------------------------------------

    total_videos = len(recent_videos)

    total_views = sum(
        video.views
        for video in recent_videos
    )

    total_likes = sum(
        video.likes
        for video in recent_videos
    )

    total_comments = sum(
        video.comments_count
        for video in recent_videos
    )

    # -----------------------------------------------------
    # Trending Keywords
    # -----------------------------------------------------

    trends = Trend.objects.all()[:10]

    trends_labels = [
        trend.keyword
        for trend in trends
    ]

    trends_data = [
        trend.frequency
        for trend in trends
    ]

    # -----------------------------------------------------
    # Overall Sentiment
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

    sentiment_labels = [
        "Positive",
        "Neutral",
        "Negative"
    ]

    sentiment_values = [
        sentiment_data["positive"],
        sentiment_data["neutral"],
        sentiment_data["negative"],
    ]

    # -----------------------------------------------------
    # Latest AI Prediction
    # -----------------------------------------------------

    latest_prediction = (
        Prediction.objects.first()
    )

    # -----------------------------------------------------
    # AI Recommendations
    # -----------------------------------------------------

    recommendations = []

    for trend in trends:

        recommendations.append({

            "keyword": trend.keyword,

            "frequency": trend.frequency,

            "viral_score": (
                trend.viral_score
                or 0
            ),

            "growth_rate": (
                trend.growth_rate
                or 0
            ),

            "idea": (
                f"Create a short-form video "
                f"about {trend.keyword}"
            ),
        })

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
        }
    )


# =========================================================
# ANALYTICS PAGE
# =========================================================

def analytics(request):

    trends = (
        Trend.objects.all()[:20]
    )

    videos = (
        YouTubePost.objects.all()[:20]
    )

    predictions = (
        Prediction.objects.all()[:20]
    )

    metrics = (
        EngagementMetric.objects.all()[:20]
    )

    sentiments = (
        SentimentAnalysis.objects
        .select_related("video")
        .all()[:20]
    )

    topics = (
        Topic.objects.all()[:20]
    )

    return render(
        request,
        "dashboard/analytics.html",
        {
            "trends": trends,

            "videos": videos,

            "predictions": predictions,

            "metrics": metrics,

            "sentiments": sentiments,

            "topics": topics,
        }
    )