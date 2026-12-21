
from django.urls import path, include
from rest_framework.routers import DefaultRouter
from api import views

router = DefaultRouter()
router.register(r'videos', views.YouTubePostViewSet)
router.register(r'trends', views.TrendViewSet)
router.register(r'predictions', views.PredictionViewSet)

urlpatterns = [
    path('overview/', views.api_overview, name='api-overview'),
    path('', include(router.urls)),
]