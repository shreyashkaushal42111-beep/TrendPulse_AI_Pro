import os

from django.contrib import admin
from django.urls import path, include
from django.http import HttpResponse

def health(request):
    response = HttpResponse("ok", content_type="text/plain")
    response["Cache-Control"] = "no-store"
    revision = os.getenv("RAILWAY_GIT_COMMIT_SHA")
    if revision:
        response["X-TrendPulse-Revision"] = revision
    return response

urlpatterns = [
    path('health/', health, name='health'),
    path('admin/', admin.site.urls),
    path('api/', include('api.urls')),
    path('', include('dashboard.urls')),
]
