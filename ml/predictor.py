"""Compatibility entry point for the original engagement estimator."""
import os
from ml.forecast import forecast

def predict_engagement(keyword=None):
    from api.models import YouTubePost
    videos = YouTubePost.objects.prefetch_related("engagement_metrics")
    if keyword:
        videos = videos.filter(title__icontains=keyword)
    estimates = []
    for video in videos:
        rows = sorted(video.engagement_metrics.all(),key=lambda x:(x.calculated_date,x.pk))
        result = forecast([r.likes+r.comments for r in rows])
        if result["available"]:
            estimates.append(result["estimate"])
    if not estimates:
        return None
    return {"keyword":keyword or "all","predicted_engagement":round(sum(estimates)/len(estimates)),
            "samples":len(estimates)}

def save_prediction(keyword=None):
    from api.models import Prediction
    result = predict_engagement(keyword)
    if result:
        return Prediction.objects.create(keyword=result["keyword"],predicted_engagement=result["predicted_engagement"])

if __name__ == "__main__":
    import django
    os.environ.setdefault("DJANGO_SETTINGS_MODULE","trendpulse.settings")
    django.setup()
    print(predict_engagement() or "Insufficient longitudinal engagement history.")

