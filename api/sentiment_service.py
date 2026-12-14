
from functools import lru_cache
from textblob import TextBlob
from nltk.sentiment import SentimentIntensityAnalyzer

from api.models import YouTubePost, SentimentAnalysis


@lru_cache(maxsize=1)
def analyzer():
    try:
        return SentimentIntensityAnalyzer()
    except LookupError:
        return None


def analyze_sentiment(text):
    """Analyze text using VADER and TextBlob."""

    if not text:
        return 0.0, "neutral"

    text = str(text)

    # VADER
    sia = analyzer()

    # TextBlob
    textblob_score = TextBlob(text).sentiment.polarity

    # Combined sentiment score
    combined_score = (sia.polarity_scores(text)["compound"] + textblob_score)/2 if sia else textblob_score

    # Sentiment classification
    if combined_score > 0.05:
        label = "positive"
    elif combined_score < -0.05:
        label = "negative"
    else:
        label = "neutral"

    return combined_score, label


def process_youtube_sentiments():
    """Analyze YouTube videos and save sentiment results."""

    videos = YouTubePost.objects.all()

    created_count = 0
    updated_count = 0

    for video in videos:

        # Analyze video title and description
        text = f"{video.title} {video.description}"

        score, label = analyze_sentiment(text)

        sentiment, created = (
            SentimentAnalysis.objects.update_or_create(
                video=video,
                defaults={
                    "text":text[:5000],
                    "sentiment_score": score,
                    "sentiment_label": label,
                    "emotion": label,
                },
            )
        )

        if created:
            created_count += 1
        else:
            updated_count += 1

    return {
        "total": videos.count(),
        "created": created_count,
        "updated": updated_count,
    }

