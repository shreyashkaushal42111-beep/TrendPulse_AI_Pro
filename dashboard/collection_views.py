from django.core.paginator import Paginator
from django.http import Http404
from django.shortcuts import render
from rest_framework.decorators import api_view
from rest_framework.response import Response
from api.collection_signals import collection_report
from api.models import YouTubePost

def report_for(request):
    raw = request.GET.get("snapshot")
    if raw is not None and (not raw.isascii() or not raw.isdigit() or len(raw)>18):
        raise Http404
    report = collection_report(int(raw) if raw is not None else None)
    if report is None:
        raise Http404
    return report

def shifts(request):
    report = report_for(request)
    direction = request.GET.get("direction","all")
    rows = report["signals"]
    term = request.GET.get("term","").strip().casefold()[:120]
    if term:
        rows = [row for row in rows if term == row["term"]]
    if direction in ("Rising","Declining","New to this list"):
        rows = [row for row in rows if row["status"]==direction]
    else:
        direction = "all"
    draft = f'What changed for keyword "{term}" in this collection?' if term else "What changed between these two YouTube collections?"
    return render(request,"studio/shifts.html",{"section":"discover","report":report,"direction":direction,"draft":draft,
        "term":term,"directions":["all","New to this list","Rising","Declining"],"results":Paginator(rows,5).get_page(request.GET.get("page"))})

@api_view(["GET"])
def shifts_api(request):
    return Response(report_for(request))

def video_themes(request, key=None):
    from ml.themes import read_catalog
    from ml.vectors import index_path
    catalog = read_catalog(index_path().resolve())
    groups = catalog["groups"] if catalog else []
    selected = None
    if key:
        selected = next((group for group in groups if group["id"] == key), None)
        if selected is None:
            raise Http404
    query = request.GET.get("q","").strip()[:120]
    if query and not selected:
        term = query.casefold()
        groups = [group for group in groups if term in group["label"].casefold() or
                  any(term in video["title"].casefold() for video in group["videos"])]
    listing = selected["videos"] if selected else groups
    results = Paginator(listing,5).get_page(request.GET.get("page"))
    # Existing indexes store the database key only. Resolve IDs just for this page.
    if selected:
        keys = [row["pk"] for row in results]
        ids = dict(YouTubePost.objects.filter(pk__in=keys).values_list("pk","video_id"))
        results.object_list = [{**row, "video_id": ids.get(row["pk"])} for row in results]
    return render(request,"studio/themes.html",{"section":"discover","catalog":catalog,"selected":selected,
        "q":query,"results":results})
