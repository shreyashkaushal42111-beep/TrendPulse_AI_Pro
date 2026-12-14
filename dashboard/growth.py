"""Read-only public views of recorded video outcomes."""
from datetime import datetime

from django.core.paginator import Paginator
from django.http import Http404
from django.shortcuts import render
from django.utils import timezone
from django.views.decorators.http import require_safe
from rest_framework.decorators import api_view
from rest_framework.response import Response

from api.models import CollectionSnapshot
from ml.outcomes import growth_report, report_url


class GrowthInputError(ValueError):
    """Safe user-facing error for an invalid collection selection."""


def snapshot_number(value):
    raw = str(value)
    if not raw.isascii() or not raw.isdecimal() or len(raw) > 18 or int(raw) < 1:
        raise GrowthInputError("Use a positive collection ID.")
    return int(raw)


def selected_report(params):
    snapshot = snapshot_number(params["snapshot"]) if "snapshot" in params else None
    expected = params.get("followup")
    if "followup" in params and snapshot is None:
        raise GrowthInputError("Choose a baseline before specifying its follow-up.")
    report = growth_report(snapshot)
    if snapshot and report is None:
        raise Http404
    if "followup" in params:
        if not report["closed"]:
            raise GrowthInputError("The baseline is still pending. Wait until its 30-hour window closes.")
        expected_id = None if expected in (None, "none") else snapshot_number(expected)
        if expected_id != report["followup"]:
            raise GrowthInputError("The collection pair has changed. Reopen the baseline to review current evidence.")
    return report


@api_view(["GET"])
def outcomes_api(request):
    try:
        report = selected_report(request.query_params)
    except GrowthInputError as exc:
        return Response({"error": str(exc)}, status=400)
    if report is None:
        return Response({"total": 0, "snapshot": None, "rows": []})
    return Response({**report, "url": report_url(report)})


@require_safe
def outcomes(request):
    try:
        report = selected_report(request.GET)
    except GrowthInputError as exc:
        return render(request, "studio/outcomes.html", {"section": "discover", "error": str(exc),
                      "baseline": request.GET.get("snapshot")}, status=400)
    context = {"section": "discover", "report": report}
    if report:
        at = datetime.fromisoformat(report["as_of"])
        captures = CollectionSnapshot.objects.filter(captured_at__lte=timezone.now())
        ids = captures.values_list("pk", flat=True)
        recent = list(captures.values_list("pk", "captured_at")[:28])
        if report["snapshot"] not in dict(recent):
            recent.append((report["snapshot"], at))
        context.update(
            recent=recent, start=at, end=datetime.fromisoformat(report["followup_at"]) if report["followup"] else None,
            closes=datetime.fromisoformat(report["closes_at"]),
            older=ids.filter(captured_at__lt=at).order_by("-captured_at").first(),
            newer=ids.filter(captured_at__gt=at).order_by("captured_at").first(),
            permalink=report_url(report),
        )
        rows = report["rows"]
        key = request.GET.get("video")
        active = request.GET.get("outcome", "all")
        if not report["closed"]:
            active = "all"
        if key is not None:
            rows = [r for r in rows if r["video_id"] == key]
            if not rows:
                raise Http404
            context["selected_video"] = key
        elif active == "unknown":
            rows = [r for r in rows if r["growth_event"] is None]
        elif active in ("met", "below"):
            rows = [r for r in rows if r["status"] == active]
        else:
            active = "all"
        context["login_return"] = report_url(report, key)
        context.update(active=active, items=Paginator(rows, 5).get_page(request.GET.get("page")),
                       filters=[("all", "All videos"), ("met", "Met both"), ("below", "Below"), ("unknown", "Unknown")])
    return render(request, "studio/outcomes.html", context)


def brief_inputs(params):
    """Accept identifiers only. Re-read public observations before saving."""
    if "snapshot" not in params or "followup" not in params:
        raise GrowthInputError("Specify the baseline and expected follow-up.")
    report = selected_report(params)
    if not report["closed"] or not report["total"]:
        raise GrowthInputError("A nonempty baseline is required.")
    video = params.get("video")
    subject = "the YouTube India list"
    if "video" in params:
        if not isinstance(video, str) or not video:
            raise GrowthInputError("Use a video ID from the baseline.")
        row = next((row for row in report["rows"] if row["video_id"] == video), None)
        if row is None:
            raise Http404
        subject = row["title"][:250]
    baseline = timezone.localtime(datetime.fromisoformat(report["as_of"]))
    question = f"24-hour growth for {subject} · {baseline:%d %b %Y, %H:%M %Z}"
    return question, report, video
