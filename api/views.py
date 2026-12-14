from rest_framework import viewsets
from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework.permissions import IsAdminUser, SAFE_METHODS, AllowAny
from api.models import YouTubePost, Trend, Prediction
from api.serializers import YouTubePostSerializer, TrendSerializer, PredictionSerializer

class CollectionViewSet(viewsets.ModelViewSet):
    def get_permissions(self):
        return [AllowAny()] if self.request.method in SAFE_METHODS else [IsAdminUser()]

class YouTubePostViewSet(CollectionViewSet):
    queryset = YouTubePost.objects.order_by("-collected_date", "-pk")
    serializer_class = YouTubePostSerializer

class TrendViewSet(CollectionViewSet):
    queryset = Trend.objects.all().order_by('-frequency', 'pk')
    serializer_class = TrendSerializer

class PredictionViewSet(CollectionViewSet):
    queryset = Prediction.objects.order_by("-prediction_date", "-pk")
    serializer_class = PredictionSerializer

@api_view(['GET'])
def api_overview(request):
    return Response({
        'videos': '/api/videos/',
        'trends': '/api/trends/',
        'video_growth': '/api/video-growth/',
        'collection_shifts': '/api/collection-shifts/',
        'predictions': '/api/predictions/'
    })
