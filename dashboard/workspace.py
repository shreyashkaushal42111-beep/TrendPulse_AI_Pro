from django.contrib import messages
from django.contrib.auth import login
from django.contrib.auth.decorators import login_required
from django.contrib.auth.forms import UserCreationForm
from django.db import transaction
from django.db.models import Count, Max, Q, Sum
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.http import require_POST
from django import forms
from django.core.paginator import Paginator
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from accounts.models import Workspace, ResearchBrief
from api.models import CollectionSnapshot, Trend, YouTubePost
from api.trend_service import determine_lifecycle, update_trends_and_history
from dashboard.views import collect_live_youtube_data
from dashboard.personalization import personal_signal, with_observations
from dashboard.history_chart import history_context
from ml.forecast import forecast

class Preferences(forms.ModelForm):
    class Meta:
        model = Workspace
        fields = ("role","interests")
        help_texts = {"interests":"Separate keywords with commas."}

def profile(request):
    return Workspace.objects.get_or_create(user=request.user)[0] if request.user.is_authenticated else None

def tag_trends(rows, saved):
    for t in rows:
        history = list(t.history.all())
        t.stage = determine_lifecycle(history,t.growth_rate) if history else "Unobserved"
        t.saved = t.pk in saved
    return rows

def page(request,section="overview"):
    if request.method == "POST" and section == "overview":
        return refresh(request)
    if section == "overview":
        summary = YouTubePost.objects.aggregate(count=Count("pk"), channels=Count("channel_name", distinct=True),
                                               views=Sum("views"), latest=Max("collected_date"))
        brief = ResearchBrief.objects.filter(user=request.user).first() if request.user.is_authenticated else None
        workspace = profile(request)
        return render(request, "studio/home.html", {"section": section, "summary": summary, "brief": brief,
            "workspace": workspace, "signal": personal_signal(workspace) if workspace else None})
    workspace = profile(request)
    saved = set(workspace.watchlist.values_list("pk",flat=True)) if workspace else set()
    query = request.GET.get("q","").strip()[:120]
    trends = Trend.objects.prefetch_related("history").order_by("-frequency","keyword")
    if section == "watchlist":
        if not workspace:
            return redirect("login")
        trends = trends.filter(pk__in=saved)
    if query:
        trends = trends.filter(keyword__icontains=query)
    rows = tag_trends(list(trends),saved)
    stages = ["Emerging","Rising","Stable","Peak","Declining","Unobserved"]
    stage = request.GET.get("stage","")
    if stage in stages:
        rows = [t for t in rows if t.stage==stage]
    videos = YouTubePost.objects.select_related("sentiment").order_by("-views","pk")
    if query:
        videos = videos.filter(Q(title__icontains=query)|Q(channel_name__icontains=query)|Q(hashtags__icontains=query))
    mode = "videos" if section == "discover" and request.GET.get("view") == "videos" else "topics"
    sort = request.GET.get("sort")
    if mode == "videos":
        sorts = {"views":"Most viewed","likes":"Most liked","comments_count":"Most discussed","upload_date":"Recently published"}
        sort = sort if sort in sorts else "views"
        listing = videos.order_by("-"+sort,"pk")
    else:
        sorts = {"frequency":"Most mentions","growth_rate":"Highest growth"}
        sort = sort if sort in sorts else "frequency"
        listing = sorted(rows,key=lambda t:-getattr(t,sort))
    results = Paginator(listing,5).get_page(request.GET.get("page"))
    params = request.GET.copy()
    params.pop("page",None)
    return render(request,"studio/page.html",{"section":section,"rows":rows,"mode":mode,"results":results,
        "params":params.urlencode(),"sorts":sorts,"sort":sort,"sort_label":sorts[sort],
        "stage":stage,"stages":stages,"q":query,
        })

def view_menu(request, choices):
    selected = request.GET.get("panel")
    return {"choices":choices,"active":selected if selected in dict(choices) else choices[0][0]}

@login_required
def compare_saved(request):
    options = list(with_observations(profile(request).watchlist.all()).order_by("keyword","pk"))
    by_id = {str(topic.pk):topic for topic in options}
    ids = request.GET.getlist("topic")
    selected = [by_id[key] for key in ids if key in by_id][:2]
    if len(selected) < 2:
        selected = options[:2]
    return render(request,"studio/compare.html",{"section":"watchlist","options":options,"selected":selected,
        "duplicate":len(selected)==2 and selected[0].pk==selected[1].pk})

def topic(request,pk):
    t = get_object_or_404(Trend,pk=pk)
    history = t.history.order_by("recorded_at","pk")
    workspace = profile(request)
    ctx = view_menu(request,[("history","Keyword history"),("forecast","Forecast"),("benchmark","Forecast track record"),("videos","Related videos")])
    ctx.update(topic=t,section="discover",saved=workspace and workspace.watchlist.filter(pk=pk).exists())
    if ctx["active"]=="forecast":
        ctx["forecast"] = forecast(list(history.values_list("frequency",flat=True)))
    elif ctx["active"]=="benchmark":
        from ml.topic_benchmark import HORIZONS, recent_collections, topic_benchmark
        hours = next((h for h in HORIZONS if str(h) == request.GET.get("hours")), HORIZONS[0])
        report = topic_benchmark(t.keyword, hours, recent_collections())
        ctx.update(benchmark=report, hours=hours, horizons=HORIZONS,
                   items=Paginator(report["observations"], 4).get_page(request.GET.get("page")))
    elif ctx["active"]=="history":
        ctx.update(history_context(request,history,"recorded_at",{"frequency":"Mentions"}))
    else:
        items = YouTubePost.objects.filter(title__icontains=t.keyword).order_by("-views","pk")
        ctx["items"] = Paginator(items,4).get_page(request.GET.get("page"))
    return render(request,"studio/topic.html",ctx)

def video_detail(request,pk):
    video = get_object_or_404(YouTubePost.objects.select_related("sentiment"),pk=pk)
    ctx = view_menu(request,[("performance","Performance"),("history","Snapshots"),("forecast","Forecast")])
    history = video.engagement_metrics.order_by("calculated_date","pk")
    if ctx["active"]=="forecast":
        ctx["forecast"] = forecast([likes+comments for likes,comments in history.values_list("likes","comments")])
    elif ctx["active"]=="history":
        ctx.update(history_context(request,history,"calculated_date",{"views":"Views","likes":"Likes","comments":"Comments"}))
    return render(request,"studio/video.html",{**ctx,"video":video,"section":"discover"})

@login_required
@require_POST
def watch(request,pk):
    t = get_object_or_404(Trend,pk=pk)
    workspace = profile(request)
    if request.POST.get("action")=="remove":
        workspace.watchlist.remove(t)
    else:
        workspace.watchlist.add(t)
    return redirect("topic",pk=pk)

def register(request):
    form = UserCreationForm(request.POST if request.method=="POST" else None)
    if request.method=="POST" and form.is_valid():
        login(request,form.save())
        return redirect("preferences")
    return render(request,"studio/form.html",{"title":"Create your account","form":form,"button":"Create account"})

@login_required
def preferences(request):
    form = Preferences(request.POST if request.method=="POST" else None,instance=profile(request))
    if request.method=="POST" and form.is_valid():
        form.save()
        return redirect("dashboard")
    return render(request,"studio/form.html",{"title":"Workspace preferences","form":form,"button":"Save preferences"})

def run_research(request,question,snapshot_id=None,parent=None):
    from ml.research import agent
    context = {"question":question,"role":profile(request).role,"library_owner":request.user.pk}
    if parent is not None:
        context["prior_sources"] = parent.result.get("sources", [])
        context["prior_focus"] = parent.result.get("focus", {})
        snapshot_id = parent.result.get("snapshot_id")
    if snapshot_id:
        context["snapshot_id"] = snapshot_id
    result = agent().invoke(context)
    result.pop("library_owner",None)
    result.pop("history_sources",None)
    result.pop("prior_sources",None)
    result.pop("prior_focus",None)
    return ResearchBrief.objects.create(user=request.user,question=question,result=result,parent=parent)

@login_required
def research(request,pk=None):
    briefs = ResearchBrief.objects.filter(user=request.user)
    brief = get_object_or_404(briefs,pk=pk) if pk is not None else None
    snapshot = None
    raw = request.POST.get("snapshot") if request.method=="POST" else request.GET.get("snapshot")
    if raw:
        if not raw.isascii() or not raw.isdigit() or len(raw)>18:
            from django.http import Http404
            raise Http404
        snapshot = get_object_or_404(CollectionSnapshot.objects.only("pk","captured_at"),pk=int(raw))
    if request.method=="POST":
        question = request.POST.get("question","").strip()
        if 2 <= len(question) <= 400:
            return redirect("brief",pk=run_research(request,question,snapshot.pk if snapshot else None,parent=brief).pk)
        messages.error(request,"Enter a question between 2 and 400 characters.")
    choices = [("findings","Findings"),("followup","Follow up"),("sources","Sources"),("method","Research steps")] if brief else [("ask","Ask a question"),("library","Saved briefs")]
    ctx = view_menu(request,choices)
    if ctx["active"]=="library":
        query = request.GET.get("q","").strip()[:120]
        ctx["q"] = query
        if query:
            briefs = briefs.filter(question__icontains=query)
        ctx["items"] = Paginator(briefs.order_by("-created","-pk"),5).get_page(request.GET.get("page"))
    elif brief and ctx["active"]=="sources":
        ctx["items"] = Paginator(brief.result.get("sources",[]),3).get_page(request.GET.get("page"))
    elif brief and ctx["active"]=="followup":
        ctx["items"] = Paginator(briefs.filter(parent=brief).order_by("-pk"),4).get_page(request.GET.get("page"))
    draft = request.POST.get("question",request.GET.get("question",""))[:400]
    return render(request,"studio/research.html",{**ctx,"brief":brief,"section":"research","draft":draft,"snapshot":snapshot})

@api_view(["GET","POST"])
@permission_classes([IsAuthenticated])
def research_api(request):
    if request.method=="POST":
        question = request.data.get("question","")
        if not isinstance(question,str) or not 2 <= len(question.strip()) <= 400:
            return Response({"error":"Enter a question between 2 and 400 characters."},status=400)
        parent = None
        if "parent_id" in request.data:
            raw = str(request.data["parent_id"])
            if not raw.isascii() or not raw.isdecimal() or len(raw)>18:
                return Response({"error":"Use a valid brief ID."}, status=400)
            parent = get_object_or_404(ResearchBrief,user=request.user,pk=int(raw))
        brief = run_research(request,question.strip(),parent=parent)
        return Response({"id":brief.pk,"parent_id":brief.parent_id,**brief.result},status=201)
    return Response(list(ResearchBrief.objects.filter(user=request.user).values("id","parent_id","question","result","created")[:40]))

@api_view(["GET","PATCH"])
@permission_classes([IsAuthenticated])
def preferences_api(request):
    workspace = profile(request)
    if request.method == "PATCH":
        data = {"role":request.data.get("role",workspace.role),"interests":request.data.get("interests",workspace.interests)}
        form = Preferences(data,instance=workspace)
        if not form.is_valid():
            return Response(form.errors,status=400)
        workspace = form.save()
    return Response({"role":workspace.role,"interests":workspace.interests})

@api_view(["GET","PUT","DELETE"])
@permission_classes([IsAuthenticated])
def watch_api(request,pk=None):
    workspace = profile(request)
    if request.method != "GET":
        if pk is None:
            return Response({"error":"Specify a topic ID in the URL."},status=400)
        trend = get_object_or_404(Trend,pk=pk)
        if request.method == "PUT":
            workspace.watchlist.add(trend)
        else:
            workspace.watchlist.remove(trend)
    return Response(list(workspace.watchlist.order_by("keyword").values("id","keyword","frequency","growth_rate")))

@login_required
@require_POST
def refresh(request):
    if not request.user.is_staff:
        from django.core.exceptions import PermissionDenied
        raise PermissionDenied
    try:
        count, new, updated = collect_live_youtube_data()
        messages.success(request,f"Collected {count} videos · {new} new · {updated} updated.")
    except Exception:
        messages.error(request,"Refresh failed. Check the YouTube key, quota and network connection.")
    return redirect("dashboard")

