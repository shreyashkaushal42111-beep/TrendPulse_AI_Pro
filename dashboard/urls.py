from django.urls import path
from dashboard.scheduled_refresh import refresh_slot
from dashboard.scheduled_backup import backup_database
from django.contrib.auth.views import LoginView, LogoutView
from . import workspace as w
from . import youtube_analytics, youtube_oauth
from .markets import channels as market_channels
from .shorts import planner, plans_api
from .views import analytics
from .collection_views import shifts, shifts_api, video_themes
from .growth import outcomes, outcomes_api
from .report_download import download_brief
from .creators import creators, compare_channels
from .channel_lookup import lookup, previews, search as channel_search

urlpatterns = [
    path("ops/database-backup/", backup_database, name="scheduled-database-backup"),
    path("ops/encrypted-archive/", backup_database, name="scheduled-encrypted-archive"),
    path("shorts/", planner, name="shorts"),
    path("api/me/shorts/", plans_api, name="shorts-api"),
    path("channels/", creators, name="creators"),
    path("channels/mine/", youtube_analytics.mine, name="youtube-mine"),
    path("channels/mine/connect/", youtube_oauth.connect, name="youtube-connect"),
    path("channels/mine/callback/", youtube_oauth.callback, name="youtube-callback"),
    path("channels/mine/disconnect/", youtube_oauth.disconnect, name="youtube-disconnect"),
    path("api/me/youtube/", youtube_analytics.report, name="youtube-report"),
    path("channels/popular/", market_channels, name="market-channels"),
    path("channels/compare/", compare_channels, name="channel-compare"),
    path("channels/lookup/", lookup, name="creator-lookup"),
    path("channels/search/", channel_search, name="creator-search"),
    path("channels/previews/", previews, name="creator-previews"),
    # Existing bookmarks and clients can still use the original paths.
    path("creators/", creators),
    path("creators/lookup/", lookup),
    path("ops/youtube-refresh/", refresh_slot, name="scheduled-youtube-refresh"),
    path("research/growth/", w.growth_brief, name="growth-brief"),
    path("discover/growth/", outcomes, name="growth-outcomes"),
    path("api/video-growth/", outcomes_api, name="growth-api"),
    path("research/<int:pk>/download/", download_brief, name="download-brief"),
    path("discover/themes/", video_themes, name="video-themes"),
    path("discover/themes/<slug:key>/", video_themes, name="video-theme"),
    path("discover/changes/", shifts, name="collection-shifts"),
    path("api/collection-shifts/", shifts_api, name="collection-shifts-api"),
    path("watchlist/compare/",w.compare_saved,name="compare-saved"),
    path("account/channel-feedback/",w.channel_feedback,name="channel-feedback"),
    path("api/me/preferences/",w.preferences_api),path("api/me/watchlist/",w.watch_api),
    path("api/me/watchlist/<int:pk>/",w.watch_api),
    path("videos/<int:pk>/",w.video_detail,name="video-detail"),
    path("",w.page,name="dashboard"),path("discover/",w.page,{"section":"discover"},name="discover"),
    path("watchlist/",w.page,{"section":"watchlist"},name="watchlist"),
    path("topics/<int:pk>/",w.topic,name="topic"),path("topics/<int:pk>/watch/",w.watch,name="watch"),
    path("research/",w.research,name="research"),path("research/<int:pk>/",w.research,name="brief"),
    path("account/register/",w.register,name="register"),path("account/preferences/",w.preferences,name="preferences"),
    path("account/login/",LoginView.as_view(template_name="studio/login.html"),name="login"),
    path("account/logout/",LogoutView.as_view(),name="logout"),path("refresh/",w.refresh,name="refresh"),
    path("analytics/",analytics,name="analytics"),path("api/research/",w.research_api,name="research-api"),
]

