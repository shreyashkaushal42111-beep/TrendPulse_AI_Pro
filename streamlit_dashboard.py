import streamlit as st
import pandas as pd
import os
import django

# Django setup FIRST - सबसे पहले!
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'trendpulse.settings')
django.setup()

# Ab import करो
from api.models import YouTubePost, Trend, Prediction
from django.db.models import Sum

st.set_page_config(page_title="TrendPulse AI - Real-time", layout="wide")

st.title("🚀 TrendPulse AI - Real-time Dashboard")

col1, col2, col3 = st.columns(3)

with col1:
    total_videos = YouTubePost.objects.count()
    st.metric("📹 Videos", total_videos)

with col2:
    total_trends = Trend.objects.count()
    st.metric("🔥 Trends", total_trends)

with col3:
    total_views = YouTubePost.objects.aggregate(Sum('views'))['views__sum'] or 0
    st.metric("👀 Views", total_views)

# Charts
st.subheader("📊 Top Videos")
videos = YouTubePost.objects.all().order_by('-views')[:10]
if videos:
    video_data = pd.DataFrame({
        'Channel': [v.channel_name for v in videos],
        'Views': [v.views for v in videos]
    })
    st.bar_chart(video_data.set_index('Channel'))

st.subheader("🔥 Top Trends")
trends = Trend.objects.all().order_by('-frequency')[:10]
if trends:
    trend_data = pd.DataFrame({
        'Keyword': [t.keyword for t in trends],
        'Frequency': [t.frequency for t in trends]
    })
    st.bar_chart(trend_data.set_index('Keyword'))

st.info("✅ Real-time Dashboard Running!")