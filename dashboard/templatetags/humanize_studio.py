import re

from django import template
register = template.Library()


@register.inclusion_tag("studio/watch_link.html")
def watch_link(video_id, title, compact=False):
    key = video_id if isinstance(video_id, str) and re.fullmatch(r"[A-Za-z0-9_-]{11}", video_id) else ""
    return {"key": key, "title": title, "compact": compact}

@register.filter
def compact(value):
    number = value or 0
    for limit, suffix in ((10**9,"B"),(10**6,"M"),(1000,"K")):
        if number >= limit:
            return f"{number/limit:.1f}{suffix}"
    return str(number)

