"""Short, evidence-based home feeds. Keep the complete report independent of preferences."""
from collections import Counter, defaultdict
import re

from django.utils import timezone

from api.models import CollectionSnapshot

SHORT_TAG = re.compile(r"(?<!\w)#shorts?\b", re.I)
LEARNING = re.compile(r"\b(tutorial|how to|lesson|guide|explained|learn|course|class|exam|science|history|education)\b", re.I)
BUSINESS = re.compile(r"\b(startup|business|launch|product|review|price|market|founder|entrepreneur|sales|brand)\b", re.I)
# The first preference is always explicit feedback, followed by interests and saved topics.
FOCUS = {
    "Student": ("Study ideas", "Learning videos first", "research", "Research a topic"),
    "Teacher": ("Classroom ideas", "Lesson ideas first", "research", "Prepare a brief"),
    "Creator": ("Content ideas", "Recent view gains first", "shorts", "Plan a Short"),
    "Entrepreneur": ("Business trends", "Business topics and discussion first", "channel-compare", "Compare partners"),
    "Marketer": ("Campaign ideas", "Audience interaction first", "channel-compare", "Compare reach"),
    "Agency": ("Client research", "Reach first", "channel-compare", "Compare channels"),
    "Brand": ("Partner shortlist", "Reach first", "creators", "Review a channel"),
    "Researcher": ("Research picks", "Discussion first", "research", "Start research"),
    "Social media manager": ("Post ideas", "Discussion first", "shorts", "Plan a Short"),
    "General": ("Your picks", "Most viewed first", "preferences", "Edit interests"),
}


def recent_changes(archive):
    """Only compare the same video IDs in two consecutive India captures."""
    current = CollectionSnapshot.objects.select_related("previous").first()
    if not current or not current.videos:
        return archive, None
    latest = {v.get("video_id"): v for v in current.videos}
    prior = current.previous
    before = {v.get("video_id"): v.get("views") for v in prior.videos} if prior else {}
    results = []
    for row in archive:
        key = row["video_id"]
        if key not in latest:
            continue
        observation = latest[key]
        for field in ("views", "likes", "comments_count"):
            if field in observation:
                row[field] = observation[field]
        start, end = before.get(key), observation.get("views")
        change = end - start if isinstance(start, int) and isinstance(end, int) else None
        results.append({**row, "change": change})
    since = timezone.localtime(prior.captured_at) if prior and any(r["change"] is not None for r in results) else None
    return results or archive, since


def recommended(rows, workspace, *, regional=False):
    role = workspace.role
    priorities = workspace.channel_preferences or {}
    interests = [t.strip().casefold() for t in workspace.interests.split(",") if t.strip()]
    saved = {term.casefold() for term in workspace.watchlist.values_list("keyword", flat=True)}
    picks = []
    for index, row in enumerate(rows):
        name = row["channel_name"]
        choice = priorities.get(name)
        if choice == "hide":
            continue
        text = (row["title"] + " " + name).casefold()
        interest = next((word for word in interests if word in text), "")
        topics = sorted(saved.intersection(row["words"]))
        match = interest or (topics[0] if topics else "")
        reason = "Preferred channel" if choice == "prefer" else match
        if regional:
            # Equal metric scores preserve chart order inside each topic and preference group.
            views, comments, likes = 0, None, None
        else:
            views, comments, likes = row["views"] or 0, row["comments_count"], row["likes"]
        score = (views,)
        if role in ("Student", "Teacher"):
            lesson = bool(LEARNING.search(text))
            score = (lesson, views if role == "Student" else comments or 0)
            if lesson:
                reason = reason or "Learning topic"
        elif role == "Entrepreneur":
            business = bool(BUSINESS.search(text))
            score = (business, comments or 0)
            if business:
                reason = reason or "Business topic"
        elif role == "Creator":
            score = (row.get("change") or 0, views)
        elif role == "Marketer":
            rate = (likes+comments)/views if views and likes is not None and comments is not None else None
            score = (rate if rate is not None else -1,)
            if rate is not None:
                reason = reason or f"{rate:.2%} interactions"
        elif role in ("Researcher", "Social media manager"):
            score = (comments or 0,)
        if not reason and comments is not None and role in ("Entrepreneur", "Researcher", "Social media manager"):
            reason = f"{comments:,} comments"
        rank = (choice == "prefer", bool(match), score, -index if regional else views)
        picks.append((rank, {**row, "reason": reason, "preferred": choice == "prefer"}))
    picks.sort(key=lambda pair: pair[0], reverse=True)
    explicit = [row for rank, row in picks if rank[0] or rank[1]]
    if explicit:
        return explicit, "Matches your channels or topics"
    note = "No topic matches in this chart" if interests or saved else ""
    if role in ("Student", "Teacher", "Entrepreneur"):
        relevant = [row for rank, row in picks if rank[2][0]]
        if relevant:
            return relevant, note
        note = "No matching topics · Showing popular videos"
    return [row for _, row in picks], note


def feed(key, label, rows, *, regional=False):
    # Public charts have positions, but no counts by viewer country.
    by_name = defaultdict(int)
    for row in rows:
        value = 1 if regional else row["views"]
        if value is not None and row["channel_name"]:
            by_name[row["channel_name"]] += value
    leaders = sorted(by_name.items(), key=lambda pair: pair[1], reverse=True)[:4]
    scale = max(by_name.values(), default=0) or 1
    channels = [{"name": name, "value": n, "width": round(n*100/scale)} for name, n in leaders]
    counts = Counter(term for row in rows for term in row["words"] if 3 <= len(term) <= 16)
    topics = [(term, n) for term, n in counts.most_common(3) if n >= 2]
    return {"id": key, "label": label, "rows": rows[:5], "count": len(rows), "channels": channels,
            "topics": topics, "ids": [r["pk"] for r in rows]}


def home_feeds(archive, workspace=None, market=None, shorts_view=False):
    if not archive:
        return {}
    latest, since = (archive, None) if market else recent_changes(archive)
    def popular(rows):
        return sorted(rows, key=lambda r: r["views"] if r["views"] is not None else -1, reverse=True)

    changes = {r["pk"]: r for r in latest}
    regional = bool(market and market != "international")
    if regional:
        # Single-country feeds have separate, independently filtered report data.
        videos, shorts = ([],latest) if shorts_view else (latest,[])
    else:
        videos = popular(latest)
        shorts = popular([changes.get(r["pk"], r) for r in archive if SHORT_TAG.search(r["title"])])
    feeds = [feed("videos", "Videos", videos, regional=regional),
             feed("shorts", "Shorts", shorts, regional=regional)]
    if workspace:
        # Use the wider recent archive for explicit interests and subject-specific roles.
        broader = (workspace.role in ("Student", "Teacher", "Entrepreneur") or workspace.interests
                   or workspace.channel_preferences or workspace.watchlist.exists())
        scope = [changes.get(r["pk"], r) for r in archive] if broader else latest
        picks, note = recommended(scope, workspace, regional=regional)
        personal = feed("personal", "For you", picks[:5], regional=regional)
        personal["focus"], personal["priority"], personal["action"], personal["cta"] = FOCUS[workspace.role]
        if regional:
            personal["priority"] = "Local trends for you"
        elif workspace.role == "Creator" and not since:
            personal["priority"] = "Most viewed first"
        if note:
            personal["priority"] = note
            if note.startswith("No matching"):
                personal["focus"] = "Popular videos"
        for public in feeds:
            for row in public["rows"]:
                row["preferred"] = (workspace.channel_preferences or {}).get(row["channel_name"]) == "prefer"
        if workspace.role != "General" or broader:
            feeds.insert(0, personal)
        else:
            feeds.append(personal)
    return {"feeds": feeds}
