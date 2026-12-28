from django.conf import settings
from django.db import models


class YouTubeConnection(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    channel_id = models.CharField(max_length=24)
    channel_title = models.CharField(max_length=200)
    credentials = models.TextField(editable=False)
    connected_at = models.DateTimeField(auto_now_add=True)
