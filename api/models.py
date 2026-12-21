
from django.db import models


class CollectionSnapshot(models.Model):
    """Immutable public evidence from one successful YouTube India collection."""

    captured_at = models.DateTimeField(unique=True)
    videos = models.JSONField()
    previous = models.ForeignKey("self", null=True, blank=True, on_delete=models.PROTECT, related_name="+")

    class Meta:
        ordering = ["-captured_at"]


class CollectionRun(models.Model):
    """A resumable ingestion cycle identified by a caller-supplied schedule slot."""
    key = models.CharField(max_length=100, unique=True)
    next_step = models.CharField(max_length=16, default="collect")
    include_digests = models.BooleanField(default=False)
    snapshot = models.ForeignKey(CollectionSnapshot, null=True, blank=True, on_delete=models.PROTECT)
    fetched = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)
    last_error = models.CharField(max_length=100, blank=True)
    scheduled_attempts = models.PositiveSmallIntegerField(default=0)
    retry_after = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-updated_at"]


# =========================================================
# 1. YouTube Videos
# =========================================================

class YouTubePost(models.Model):
    video_id = models.CharField(max_length=255, unique=True)
    title = models.CharField(max_length=500)
    channel_name = models.CharField(max_length=255)
    description = models.TextField(blank=True)

    views = models.BigIntegerField(default=0)
    likes = models.BigIntegerField(default=0)
    comments_count = models.BigIntegerField(default=0)

    video_url = models.URLField()
    hashtags = models.TextField(blank=True)

    upload_date = models.DateTimeField()
    collected_date = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.title


# =========================================================
# 2. Trends
# =========================================================

class Trend(models.Model):
    SENTIMENT_CHOICES = [
        ("positive", "Positive"),
        ("neutral", "Neutral"),
        ("negative", "Negative"),
    ]

    keyword = models.CharField(
        max_length=255,
        db_index=True
    )

    frequency = models.IntegerField(default=0)
    growth_rate = models.FloatField(default=0)

    sentiment_score = models.FloatField(
        null=True,
        blank=True
    )

    sentiment_label = models.CharField(
        max_length=50,
        choices=SENTIMENT_CHOICES,
        blank=True
    )

    viral_score = models.IntegerField(
        null=True,
        blank=True
    )

    trend_date = models.DateField(
        auto_now_add=True,
        db_index=True
    )

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    def __str__(self):
        return self.keyword


# =========================================================
# 3. Trend History
# =========================================================

class TrendHistory(models.Model):
    trend = models.ForeignKey(
        Trend,
        on_delete=models.CASCADE,
        related_name="history"
    )

    frequency = models.IntegerField(default=0)

    viral_score = models.FloatField(default=0)

    sentiment_score = models.FloatField(
        null=True,
        blank=True
    )

    recorded_at = models.DateTimeField(
        auto_now_add=True,
        db_index=True
    )

    class Meta:
        ordering = ["recorded_at"]
        indexes = [
            models.Index(
                fields=["trend", "recorded_at"],
                name="trend_history_time_idx"
            )
        ]

    def __str__(self):
        return (
            f"{self.trend.keyword} - "
            f"{self.recorded_at}"
        )


# =========================================================
# 4. Predictions
# =========================================================

class Prediction(models.Model):
    keyword = models.CharField(max_length=255)

    predicted_engagement = models.BigIntegerField(
        default=0
    )

    viral_probability = models.FloatField(
        default=0
    )

    confidence_score = models.FloatField(
        default=0
    )

    prediction_date = models.DateTimeField(
        auto_now_add=True
    )

    def __str__(self):
        return self.keyword


# =========================================================
# 5. Per-Video Sentiment Analysis
# =========================================================

class SentimentAnalysis(models.Model):
    video = models.OneToOneField(
        YouTubePost,
        on_delete=models.CASCADE,
        related_name="sentiment",
        null=True,
        blank=True
    )

    text = models.TextField()

    sentiment_score = models.FloatField()

    sentiment_label = models.CharField(
        max_length=50
    )

    emotion = models.CharField(
        max_length=100,
        blank=True
    )

    analyzed_date = models.DateTimeField(
        auto_now=True
    )

    def __str__(self):
        video_title = (
            self.video.title[:50]
            if self.video
            else "Unknown Video"
        )

        return f"{video_title} - {self.sentiment_label}"


# =========================================================
# 6. Engagement Metrics
# =========================================================

class EngagementMetric(models.Model):
    video = models.ForeignKey(
        YouTubePost,
        on_delete=models.CASCADE,
        related_name="engagement_metrics",
        null=True,
        blank=True
    )

    likes = models.BigIntegerField(default=0)
    comments = models.BigIntegerField(default=0)
    views = models.BigIntegerField(default=0)

    engagement_rate = models.FloatField(
        default=0
    )

    calculated_date = models.DateTimeField(
        auto_now_add=True
    )

    def __str__(self):
        return f"Engagement - {self.video}"


# =========================================================
# 7. Topics
# =========================================================

class Topic(models.Model):
    name = models.CharField(
        max_length=255,
        unique=True
    )

    description = models.TextField(
        blank=True
    )

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    def __str__(self):
        return self.name


# =========================================================
# 8. Reports
# =========================================================

class Report(models.Model):
    title = models.CharField(
        max_length=255
    )

    description = models.TextField(
        blank=True
    )

    generated_date = models.DateTimeField(
        auto_now_add=True
    )

    report_type = models.CharField(
        max_length=100,
        blank=True
    )

    def __str__(self):
        return self.title


# =========================================================
# 9. Admin Logs
# =========================================================

class AdminLog(models.Model):
    action = models.CharField(
        max_length=255
    )

    description = models.TextField(
        blank=True
    )

    created_at = models.DateTimeField(
        auto_now_add=True
    )

    def __str__(self):
        return self.action
