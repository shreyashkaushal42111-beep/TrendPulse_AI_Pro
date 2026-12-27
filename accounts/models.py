import uuid

from django.conf import settings
from django.db import models

class Workspace(models.Model):
    ROLES = [(x,x) for x in ("General","Student","Teacher","Creator","Entrepreneur","Marketer",
                              "Brand","Agency","Social media manager","Researcher")]
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    role = models.CharField(max_length=32, choices=ROLES, default="General")
    interests = models.CharField(max_length=200, blank=True)
    home_market = models.CharField(max_length=16, blank=True, null=True)
    # Nullable for compatibility with earlier app versions during a rolling release.
    channel_preferences = models.JSONField(blank=True, null=True)
    watchlist = models.ManyToManyField("api.Trend", blank=True)

class ShortPlan(models.Model):
    STAGES = [(s, s) for s in ("Idea", "In progress", "Ready", "Published")]
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    client_id = models.CharField(max_length=64)
    revision = models.UUIDField(default=uuid.uuid4, editable=False)
    title = models.CharField(max_length=160)
    channel = models.CharField(max_length=120, blank=True)
    stage = models.CharField(max_length=20, choices=STAGES, default="Idea")
    target_date = models.DateField(null=True, blank=True)
    url = models.CharField(max_length=500, blank=True)
    notes = models.TextField(max_length=1500, blank=True)

    class Meta:
        ordering = ["-pk"]
        constraints = [
            models.UniqueConstraint(fields=["user", "client_id"], name="unique_user_short_plan")
        ]


class ResearchBrief(models.Model):
    parent = models.ForeignKey("self", related_name="followups", null=True, blank=True, on_delete=models.SET_NULL)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    question = models.CharField(max_length=400)
    result = models.JSONField()
    created = models.DateTimeField(auto_now_add=True)
    digest_date = models.DateField(null=True, blank=True)
    digest_topic = models.ForeignKey("api.Trend", null=True, blank=True, on_delete=models.SET_NULL)
    class Meta:
        ordering = ["-created"]
        constraints = [models.UniqueConstraint(fields=["user", "digest_date", "digest_topic"],
                                               name="unique_daily_topic_digest")]

