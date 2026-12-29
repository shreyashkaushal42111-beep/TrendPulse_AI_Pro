from django.conf import settings
from django.db import models


class YouTubeConnection(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="youtube_connections")
    channel_id = models.CharField(max_length=24)
    channel_title = models.CharField(max_length=200)
    credentials = models.TextField(editable=False)
    connected_at = models.DateTimeField(auto_now_add=True)
    last_selected_at = models.DateTimeField(null=True, editable=False)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "channel_id"], name="unique_user_youtube_channel"),
        ]
