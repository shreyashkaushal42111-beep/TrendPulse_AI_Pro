"""Refresh the same YouTube collection used by the Django dashboard."""
import os
import django

if __name__ == "__main__":
    os.environ.setdefault("DJANGO_SETTINGS_MODULE","trendpulse.settings")
    django.setup()
    from dashboard.views import collect_live_youtube_data
    count,created,updated = collect_live_youtube_data()
    print(f"{count} fetched, {created} new, {updated} updated.")

