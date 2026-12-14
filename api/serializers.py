from rest_framework import serializers
from api.models import YouTubePost, Trend, Prediction

class YouTubePostSerializer(serializers.ModelSerializer):
    class Meta:
        model = YouTubePost
        fields = ['id', 'video_id', 'title', 'channel_name', 'views', 'likes', 'comments_count', 'video_url']

class TrendSerializer(serializers.ModelSerializer):
    class Meta:
        model = Trend
        fields = ['id', 'keyword', 'frequency', 'viral_score', 'sentiment_label']

class PredictionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Prediction
        fields = ['id', 'keyword', 'prediction_date', 'predicted_engagement', 'viral_probability', 'confidence_score']