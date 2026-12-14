from django.contrib.auth.decorators import login_required
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_GET

from accounts.models import ResearchBrief


@login_required
@require_GET
def download_brief(request, pk):
    brief = get_object_or_404(ResearchBrief, pk=pk, user=request.user)
    result = brief.result
    lines = [brief.question, timezone.localtime(brief.created).strftime("%d %B %Y, %H:%M %Z"), "", "Findings", ""]
    if brief.parent_id:
        lines.extend(["Previous question", request.build_absolute_uri(reverse("brief", args=[brief.parent_id])), ""])
    if result.get("overview"):
        lines.extend([result["overview"], ""])
    comparison = result.get("comparison")
    if comparison:
        lines.extend([comparison["unit"], f"Search terms: {comparison['query']}"])
        for row in comparison["rows"]:
            origin = "Saved" if row["ref"] == 1 else "Search"
            lines.append(f"[{row['ref']}] {origin} · {row['date']} · {row['value']} · {row['label']}")
        lines.extend(["", "Evidence", ""])
    for i, source in enumerate(result.get("sources", []), 1):
        lines.extend([f"[{i}] {source['label']}", source["fact"], f"Observed: {source['observed']}",
                      request.build_absolute_uri(source["url"])])
        if source.get("matched_by"):
            lines.append(f"Retrieved via {source['matched_by']}")
        if source.get("growth_url"):
            lines.append(request.build_absolute_uri(source["growth_url"]))
        if source.get("watch_url"):
            lines.append(source["watch_url"])
        if source.get("brief_url"):
            lines.append(f"Original brief [{source['original_source']}] · {request.build_absolute_uri(source['brief_url'])}")
        lines.append("")
    if not result.get("sources"):
        lines.append(result.get("answer", "No matching evidence."))
    if result.get("idea"):
        lines.extend(["", "Suggested next step", result["idea"]])
    lines.extend(["", "Research steps", *result.get("steps", []), result.get("engine", "")])
    response = HttpResponse("\n".join(lines), content_type="text/plain; charset=utf-8")
    response["Content-Disposition"] = f'attachment; filename="trendpulse-brief-{brief.pk}.txt"'
    response["Cache-Control"] = "private, no-store"
    return response
