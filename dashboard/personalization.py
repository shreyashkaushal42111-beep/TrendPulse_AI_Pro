from django.db.models import F, OuterRef, Q, Subquery
from django.db.models.functions import Abs
from api.models import Trend, TrendHistory

RESEARCH_ACTIONS = {
    "General": ("Explore this topic","Which videos about {topic} have the most views?"),
    "Student": ("Find study examples","Which videos about {topic} could I compare for a class project?"),
    "Teacher": ("Find classroom examples","Which videos about {topic} could I use to start a classroom discussion?"),
    "Entrepreneur": ("Explore potential partners","Which videos about {topic} have the most views for a potential partnership?"),
    "Creator": ("Plan a video","Which videos about {topic} could inspire a new explainer?"),
    "Marketer": ("Build a campaign brief","Which videos about {topic} have the most views for a campaign brief?"),
    "Brand": ("Review brand fit","What does the video text sentiment around {topic} show?"),
    "Agency": ("Prepare a client update","Summarize the growth history of {topic} for a client."),
    "Social media manager": ("Plan a discussion post","Which videos about {topic} could inform a content plan?"),
    "Researcher": ("Audit topic history","How has the frequency of {topic} changed across snapshots?"),
}

def with_observations(trends):
    history = TrendHistory.objects.filter(trend_id=OuterRef("pk")).order_by("-recorded_at","-pk")
    return trends.annotate(
        current_count=Subquery(history.values("frequency")[:1]),
        previous_count=Subquery(history.values("frequency")[1:2]),
        observed=Subquery(history.values("recorded_at")[:1]),
    ).annotate(delta=F("current_count")-F("previous_count"))

def personal_signal(workspace):
    interests = [term.strip() for term in workspace.interests.split(",") if term.strip()]
    saved = workspace.watchlist.values("pk")
    scope = Q(pk__in=saved)
    for term in interests:
        scope |= Q(keyword__icontains=term)
    ranked = with_observations(Trend.objects.filter(scope)).annotate(movement=Abs("delta"))
    topic = ranked.order_by(F("movement").desc(nulls_last=True),F("observed").desc(nulls_last=True),"pk").first()
    if topic is None:
        return None
    reason = "On your watchlist" if saved.filter(pk=topic.pk).exists() else "Matches your interests"
    action,question = RESEARCH_ACTIONS.get(workspace.role,RESEARCH_ACTIONS["General"])
    return {"topic":topic,"reason":reason,"action":action,"question":question.format(topic=topic.keyword)}
