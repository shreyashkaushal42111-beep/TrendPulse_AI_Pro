from django.contrib import messages
from django.contrib.auth import login
from django.contrib.auth.views import redirect_to_login
from django.contrib.auth.decorators import login_required
from django.contrib.auth.forms import UserCreationForm
from django.http import Http404
from django.http import HttpResponseBadRequest
from django.db import transaction
from django.db.models import Count, Max, Q
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_POST
from django.views.decorators.cache import never_cache
from django import forms
from django.core.paginator import Paginator
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from accounts.models import Workspace, ResearchBrief
from api.models import CollectionSnapshot, Trend, YouTubePost
from api.collection_signals import title_terms
from dashboard.pulse import keyword_history
from dashboard.markets import MARKETS, chart, selected_market
from dashboard.countries import COUNTRIES
from dashboard.home import home_feeds
from api.trend_service import determine_lifecycle, update_trends_and_history
from dashboard.compare_brief import ComparisonForm
from dashboard.growth import GrowthInputError, brief_inputs
from dashboard.views import collect_live_youtube_data
from dashboard.personalization import personal_signal, with_observations
from dashboard.history_chart import history_context
from ml.forecast import forecast

class Preferences(forms.ModelForm):
    home_market = forms.ChoiceField(label="Default chart", required=False,
                                   choices=[("", "India archive"), *MARKETS.items()])

    class Meta:
        model = Workspace
        fields = ("role","interests","home_market")
        help_texts = {"interests":"Separate topics or channel names with commas. For example, technology, cricket."}

def profile(request):
    return Workspace.objects.get_or_create(user=request.user)[0] if request.user.is_authenticated else None

def tag_trends(rows):
    for t in rows:
        history = list(t.history.all())
        t.stage = determine_lifecycle(history,t.growth_rate) if history else "Unobserved"
    return rows

@never_cache
def page(request,section="overview"):
    if request.method == "POST" and section == "overview":
        return refresh(request)
    if section == "overview":
        workspace = profile(request)
        context = {"section": section, "markets": MARKETS, "workspace": workspace}
        market = request.GET.get("market", selected_market(request))
        if "market" in request.GET and (market in MARKETS or market == ""):
            request.session["chart_market"] = market
        if market in MARKETS:
            shorts = market in COUNTRIES and request.GET.get("feed") == "shorts"
            data = chart(market,shorts=True) if shorts else chart(market)
            return render(request, "studio/home.html", {**context, **data,
                **home_feeds(data["archive"], workspace, market=market, shorts_view=shorts)})
        summary = YouTubePost.objects.aggregate(count=Count("pk"), latest=Max("collected_date"))
        # Bound browser-side similarity work and expose only public fields.
        archive = list(YouTubePost.objects.order_by("-collected_date", "-pk").values(
            "pk", "video_id", "title", "channel_name", "views", "likes", "comments_count", "upload_date"
        )[:300])
        for row in archive:
            row["url"] = reverse("video-detail", args=[row["pk"]])
            if row["upload_date"]:
                row["upload_date"] = timezone.localtime(row["upload_date"]).isoformat()
            row["words"] = sorted(title_terms(row["title"]))
        return render(request, "studio/home.html", {**context, "summary": summary, "archive": archive,
            "signal": personal_signal(workspace) if workspace else None,
            **home_feeds(archive, workspace),
            "market_name": "India archive", "pulse_history": keyword_history(archive)})
    query = request.GET.get("q","").strip()[:120]
    stages = ["Emerging","Rising","Stable","Peak","Declining","Unobserved"]
    mode = "videos" if section == "discover" and request.GET.get("view") == "videos" else "topics"
    sort = request.GET.get("sort")
    stage = ""
    if mode == "videos":
        videos = YouTubePost.objects.only("title", "channel_name", "video_id", "views", "likes", "comments_count", "upload_date")
        if query:
            videos = videos.filter(Q(title__icontains=query)|Q(channel_name__icontains=query)|Q(hashtags__icontains=query))
        sorts = {"views":"Most viewed","likes":"Most liked","comments_count":"Most discussed","upload_date":"Recently published"}
        sort = sort if sort in sorts else "views"
        listing = videos.order_by("-"+sort,"pk")
    else:
        trends = Trend.objects.prefetch_related("history").order_by("-frequency","keyword")
        if section == "watchlist":
            if not request.user.is_authenticated:
                return redirect_to_login(request.get_full_path())
            trends = profile(request).watchlist.prefetch_related("history").order_by("-frequency","keyword")
        if query:
            trends = trends.filter(keyword__icontains=query)
        rows = tag_trends(list(trends))
        if request.GET.get("stage") in stages:
            stage = request.GET["stage"]
            rows = [t for t in rows if t.stage == stage]
        sorts = {"frequency":"Most mentions","growth_rate":"Highest growth"}
        sort = sort if sort in sorts else "frequency"
        listing = sorted(rows,key=lambda t:-getattr(t,sort))
    results = Paginator(listing,5).get_page(request.GET.get("page"))
    params = request.GET.copy()
    params.pop("page",None)
    return render(request,"studio/page.html",{"section":section,"mode":mode,"results":results,"markets":MARKETS,
        "params":params.urlencode(),"sorts":sorts,"sort":sort,"sort_label":sorts[sort],
        "stage":stage,"stages":stages,"q":query,
        })

def view_menu(request, choices):
    selected = request.GET.get("panel")
    return {"choices":choices,"active":selected if selected in dict(choices) else choices[0][0]}

@never_cache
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

@never_cache
@login_required
def preferences(request):
    form = Preferences(request.POST if request.method=="POST" else None,instance=profile(request))
    if request.method=="POST" and form.is_valid():
        form.save()
        request.session.pop("chart_market", None)
        return redirect("dashboard")
    return render(request,"studio/form.html",{"title":"Customize your dashboard","form":form,
        "feedback": list((form.instance.channel_preferences or {}).items()),"button":"Save preferences"})

@never_cache
@login_required
@require_POST
@transaction.atomic
def channel_feedback(request):
    action = request.POST.get("action")
    name = request.POST.get("channel", "").strip()
    if action not in ("prefer", "hide", "remove") or not 1 <= len(name) <= 300:
        return HttpResponseBadRequest("Choose a channel and a feedback option.")
    workspace, _ = Workspace.objects.select_for_update().get_or_create(user=request.user)
    choices = workspace.channel_preferences or {}
    choices.pop(name, None)
    if action != "remove":
        choices[name] = action
    if len(choices) > 100:
        messages.info(request, "Remove a channel in Preferences before adding another.")
        return redirect("preferences")
    workspace.channel_preferences = choices
    workspace.save(update_fields=["channel_preferences"])
    if request.POST.get("from") == "preferences":
        return redirect("preferences")
    market = request.POST.get("market")
    return redirect(reverse("dashboard") + "?market=" + (market if market in MARKETS else "") + "#personal")

def run_research(request,question,snapshot_id=None,parent=None,*,growth_data=None,growth_video=None,compare_spec=None):
    from ml.research import agent
    context = {"question":question,"role":profile(request).role,"library_owner":request.user.pk}
    if growth_data is not None:
        context["growth_data"] = growth_data
        if growth_video:
            context["growth_video"] = growth_video
    if parent is not None:
        if parent.user_id != request.user.pk:
            raise Http404
        context["prior_sources"] = parent.result.get("sources", [])
        context["prior_focus"] = parent.result.get("focus", {})
        if compare_spec:
            context["compare_spec"] = compare_spec
        else:
            snapshot_id = parent.result.get("snapshot_id")
    if snapshot_id:
        context["snapshot_id"] = snapshot_id
    result = agent().invoke(context)
    result.pop("compare_spec", None)
    result.pop("growth_data", None)
    result.pop("library_owner",None)
    result.pop("history_sources",None)
    result.pop("prior_sources",None)
    result.pop("prior_focus",None)
    return ResearchBrief.objects.create(user=request.user,question=question,result=result,parent=parent)

def save_comparison(request, form):
    question, spec = form.inputs()
    return run_research(request, question, parent=form.parent, compare_spec=spec)


def save_growth(request, params):
    question, report, video = brief_inputs(params)
    return run_research(request, question, growth_data=report, growth_video=video)


@login_required
@require_POST
def growth_brief(request):
    try:
        brief = save_growth(request, request.POST)
    except GrowthInputError as exc:
        return render(request, "studio/outcomes.html", {"section": "discover", "error": str(exc),
                      "baseline": request.POST.get("snapshot")}, status=400)
    return redirect("brief", pk=brief.pk)


@never_cache
@login_required
def research(request,pk=None):
    briefs = ResearchBrief.objects.filter(user=request.user)
    brief = get_object_or_404(briefs,pk=pk) if pk is not None else None
    comparing = request.method == "POST" and request.POST.get("mode") == "compare"
    compare_form = ComparisonForm(brief, request.POST if comparing else None) if brief else None
    if comparing and (compare_form is None or not compare_form.fields["source"].choices):
        raise Http404
    snapshot = None
    raw = request.POST.get("snapshot") if request.method=="POST" else request.GET.get("snapshot")
    if raw:
        if not raw.isascii() or not raw.isdigit() or len(raw)>18:
            raise Http404
        snapshot = get_object_or_404(CollectionSnapshot.objects.only("pk","captured_at"),pk=int(raw))
    question_error = ""
    if comparing:
        if compare_form.is_valid():
            return redirect("brief", pk=save_comparison(request, compare_form).pk)
    elif request.method=="POST":
        question = request.POST.get("question","").strip()
        if 2 <= len(question) <= 400:
            return redirect("brief",pk=run_research(request,question,snapshot.pk if snapshot else None,parent=brief).pk)
        question_error = "Enter a question between 2 and 400 characters."
    choices = [("findings","Findings"),("followup","Follow up"),("sources","Sources"),("method","Research steps")] if brief else [("ask","Ask a question"),("library","Saved briefs")]
    eligible_sources = {i for i, _ in compare_form.fields["source"].choices} if compare_form else set()
    if eligible_sources:
        choices.insert(2, ("compare", "Compare videos"))
        if request.method == "GET":
            selected = next((i for i in eligible_sources if str(i) == request.GET.get("source")), None)
            if selected is not None:
                compare_form.initial["source"] = selected
    ctx = view_menu(request,choices)
    if question_error:
        ctx["active"] = "followup" if brief else "ask"
        ctx["question_error"] = question_error
    ctx["compare_form"] = compare_form
    ctx["eligible_sources"] = eligible_sources
    if comparing:
        ctx["active"] = "compare"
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

@never_cache
@api_view(["GET","POST"])
@permission_classes([IsAuthenticated])
def research_api(request):
    if request.method=="POST":
        if not hasattr(request.data, "get"):
            return Response({"error": "Send an object."}, status=400)
        if "growth" in request.data:
            params = request.data["growth"]
            if set(request.data) != {"growth"} or not isinstance(params, dict) or set(params) - {"snapshot", "followup", "video"}:
                return Response({"error": "Send growth separately with snapshot, followup and optional video."}, status=400)
            try:
                brief = save_growth(request, params)
            except GrowthInputError as exc:
                return Response({"error": str(exc)}, status=400)
            return Response({"id": brief.pk, "parent_id": None, **brief.result}, status=201)
        parent = None
        if "parent_id" in request.data:
            raw = str(request.data["parent_id"])
            if not raw.isascii() or not raw.isdecimal() or len(raw)>18:
                return Response({"error":"Use a valid brief ID."}, status=400)
            parent = get_object_or_404(ResearchBrief,user=request.user,pk=int(raw))
        if "compare" in request.data:
            params = request.data["compare"]
            if (parent is None or set(request.data) != {"compare", "parent_id"} or
                    not isinstance(params, dict) or set(params) != {"source", "query", "metric"} or
                    not isinstance(params["query"], str)):
                return Response({"error": "Use parent_id and compare with source, query and metric."}, status=400)
            form = ComparisonForm(parent, params)
            if not form.is_valid():
                return Response({"errors": form.errors}, status=400)
            brief = save_comparison(request, form)
            return Response({"id": brief.pk, "parent_id": parent.pk, **brief.result}, status=201)
        question = request.data.get("question","")
        if not isinstance(question,str) or not 2 <= len(question.strip()) <= 400:
            return Response({"error":"Enter a question between 2 and 400 characters."},status=400)
        brief = run_research(request,question.strip(),parent=parent)
        return Response({"id":brief.pk,"parent_id":brief.parent_id,**brief.result},status=201)
    return Response(list(ResearchBrief.objects.filter(user=request.user).values("id","parent_id","question","result","created")[:40]))

@never_cache
@api_view(["GET","PATCH"])
@permission_classes([IsAuthenticated])
def preferences_api(request):
    workspace = profile(request)
    if request.method == "PATCH":
        if not hasattr(request.data, "get"):
            return Response({"error":"Send an object."}, status=400)
        data = {"role":request.data.get("role",workspace.role),"interests":request.data.get("interests",workspace.interests),
                  "home_market":request.data.get("home_market",workspace.home_market)}
        form = Preferences(data,instance=workspace)
        if not form.is_valid():
            return Response(form.errors,status=400)
        workspace = form.save()
        if "home_market" in request.data:
            request.session.pop("chart_market", None)
    return Response({"role":workspace.role,"interests":workspace.interests,"home_market":workspace.home_market or ""})

@never_cache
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

