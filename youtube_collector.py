import os
from dotenv import load_dotenv
from googleapiclient.discovery import build
import django

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'trendpulse.settings')
django.setup()

from api.models import YouTubePost, Trend

load_dotenv()

print("🚀 TrendPulse AI - YouTube Collector\n")

api_key = os.getenv('YOUTUBE_API_KEY')
youtube = build('youtube', 'v3', developerKey=api_key)
print("✅ YouTube API connected!")

keywords = ['AI', 'Python', 'Machine Learning', 'Data Science', 'Web Development']
total_videos = 0

for keyword in keywords:
    print(f"\n🔍 Searching: {keyword}")
    
    try:
        request = youtube.search().list(
            q=keyword,
            part='snippet',
            type='video',
            maxResults=10,
            order='viewCount'
        )
        response = request.execute()
        
        for item in response.get('items', []):
            video_id = item['id']['videoId']
            title = item['snippet']['title']
            channel = item['snippet']['channelTitle']
            
            stats_request = youtube.videos().list(
                id=video_id,
                part='statistics,snippet'
            )
            stats_response = stats_request.execute()
            
            if stats_response['items']:
                stats = stats_response['items'][0]['statistics']
                snippet = stats_response['items'][0]['snippet']
                
                YouTubePost.objects.get_or_create(
                    video_id=video_id,
                    defaults={
                        'title': title,
                        'channel_name': channel,
                        'description': snippet.get('description', ''),
                        'views': int(stats.get('viewCount', 0)),
                        'likes': int(stats.get('likeCount', 0)),
                        'comments_count': int(stats.get('commentCount', 0)),
                        'video_url': f'https://www.youtube.com/watch?v={video_id}',
                        'hashtags': ' '.join(snippet.get('tags', [])),
                        'upload_date': snippet['publishedAt'],
                    }
                )
                total_videos += 1
                print(f"✅ {title[:50]}...")
    
    except Exception as e:
        print(f"❌ Error: {e}")

print(f"\n{'='*50}")
print(f"✅ COLLECTION COMPLETE!")
print(f"{'='*50}")
print(f"Total videos: {YouTubePost.objects.count()}")
print(f"Total trends: {Trend.objects.count()}")