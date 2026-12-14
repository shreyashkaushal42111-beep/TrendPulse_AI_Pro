"""Turn a frozen collection comparison into compact, traceable research evidence."""
import re
from datetime import datetime

from django.utils import timezone

from ml.outcomes import growth_report, report_url


def asks_for_growth(question):
    """Route whole-list outcome questions without swallowing topic or prediction requests."""
    text = " ".join(question.casefold().split()).rstrip("?.! ")
    horizon = r"24[- ]?(?:hours?|hrs?|h)"
    return any(re.fullmatch(pattern, text) for pattern in (
        rf"(?:show (?:me )?)?(?:the )?{horizon} video growth(?: report)?",
        rf"which videos? gained the most views (?:in|over|after) {horizon}",
        rf"how many videos met (?:the |both )?{horizon} growth thresholds?",
        rf"what (?:is|was) (?:the )?{horizon} (?:video )?growth coverage",
    ))


def _count(value):
    return "unavailable" if value is None else f"{value:,}"


def _date(iso):
    return timezone.localtime(datetime.fromisoformat(iso)).strftime("%d %b %Y, %H:%M %Z")


def _summary(report):
    measured = report["measured"]
    if not report["followup"]:
        return (f"No collection was recorded 18–30 hours after {_date(report['as_of'])}. "
                f"All {report['total']} video outcomes are unknown.")
    period = f"{_date(report['as_of'])} to {_date(report['followup_at'])} ({report['elapsed_hours']} h)"
    result = (f"{report['met']} of {measured} measured videos met both thresholds."
              if measured else "No video had comparable view counts.")
    summary = f"{period}. {result} Coverage: {measured} of {report['total']} baseline videos."
    if report["unknown"]:
        summary += f" {report['unknown']} unknown. Videos can leave the list before follow-up."
    return summary


def _example(report, row):
    counts = f"{report['as_of']}: {_count(row['views'])} baseline views."
    if report["followup"]:
        counts += f" {report['followup_at']}: {_count(row['followup_views'])} follow-up views."
    if row["view_gain"] is not None:
        counts += f" Gain: {row['view_gain']:,} views."
    return {
        "kind": "growth_video", "label": row["title"], "url": report_url(report, row["video_id"]),
        "watch_url": row["url"], "observed": report["followup_at"] or report["as_of"],
        "fact": f"{counts} {row['reason']}.", "video_id": row["video_id"],
        "baseline_at": report["as_of"], "followup_at": report["followup_at"],
        "baseline_views": row["views"], "followup_views": row["followup_views"],
        "view_gain": row["view_gain"], "growth_event": row["growth_event"], "status": row["status"],
    }


def growth_evidence(state):
    report = state.get("growth_data") or growth_report()
    steps = state["steps"] + ["Choose the nearest list to 24 hours after the baseline (18–30 hours)"]
    if not report or not report["total"]:
        return {"steps": steps, "sources": [], "empty_reason": "A stored baseline list is needed."}
    if not report["closed"]:
        status = (f"The list captured on {_date(report['as_of'])} is still pending. "
                  f"The window closes at {_date(report['closes_at'])}.")
        source = {"kind": "growth_pending", "label": "Pending YouTube India comparison",
                  "observed": report["as_of"], "url": report_url(report), "fact": status}
        return {"steps": steps + ["Wait for the window to close before selecting a follow-up"],
                "snapshot_id": report["snapshot"], "sources": [source], "overview": f"{status} [1]"}

    rule = f"At least {report['min_gain']:,} extra views and at least {report['multiplier']}× baseline views."
    summary = _summary(report)
    cohort = {
        "kind": "growth_cohort", "label": "YouTube India · 24-hour growth",
        "url": report_url(report), "observed": report["followup_at"] or report["as_of"],
        "fact": f"{summary} {rule}",
        "baseline_at": report["as_of"], "followup_at": report["followup_at"],
        "reasons": report["statuses"],
    }
    rows = report["rows"]
    video = state.get("growth_video")
    if video:
        rows = [row for row in rows if row["video_id"] == video]
        if not rows:
            return {"steps": steps, "sources": [], "empty_reason": "Video absent from the baseline."}
    # Keep the full denominator in source 1. Never rank unknown outcomes as zero.
    examples = [_example(report, row) for row in rows[:3]]
    sources = [cohort, *examples]
    focus = {"metrics": ["view_gain"], "leaders": []}
    overview = f"{summary} [1] {rule}"
    if video:
        row = rows[0]
        observation = f"{_count(row['views'])} → {_count(row['followup_views'])} views"
        if row["view_gain"] is not None:
            observation += f" (+{row['view_gain']:,})"
        overview = f"{observation}. {row['reason']} [2]. {overview}"
    elif report["measured"]:
        best = rows[0]["view_gain"]
        ties = sum(row["view_gain"] == best for row in rows)
        title = rows[0]["title"]
        short = title if len(title) <= 64 else title[:61] + "…"
        overview += f" Largest recorded gain: {best:,} views for “{short}” [2]."
        if ties > 1:
            overview += f" {ties} videos tied for this gain [1]."
    if examples[0]["view_gain"] is not None:
        focus["leaders"] = [i for i, source in enumerate(examples, 2)
                            if source["view_gain"] == examples[0]["view_gain"]]
    return {
        "snapshot_id": report["snapshot"], "sources": sources, "overview": overview, "focus": focus,
        "growth": {k: v for k, v in report.items() if k != "rows"},
        "steps": steps + ["Match baseline IDs in one follow-up and exclude missing or decreased counters",
                          "Cite the whole list and the selected video" if video else
                          "Cite the whole list and up to three examples by measured gain, unknowns last"],
    }


def growth_followup(question, sources, prior_metrics):
    """Only compare examples that survived the owner's follow-up selection."""
    cohort = next((i for i, s in enumerate(sources, 1) if s["kind"] == "growth_cohort"), None)
    if sources[0]["kind"] == "growth_pending":
        return {"overview": f"At the time of this brief: {sources[0]['fact']} [1]"}
    if re.search(r"\b(unknown|missing|absent|unmeasured|unclassified|gaps?)\b", question) and cohort:
        summary = sources[cohort - 1]
        reasons = [f"{r['reason']}: {r['count']}" for r in summary.get("reasons", [])
                   if r["status"] not in {"met", "below"}]
        detail = ". ".join(reasons) or "All baseline videos were measured"
        return {"overview": f"{detail}. {summary['fact']} [{cohort}]"}
    if re.search(r"\b(coverage|thresholds?|how many (?:videos|outcomes|met|qualified))\b", question) and cohort:
        return {"overview": f"[{cohort}] {sources[cohort-1]['fact']}"}
    if re.search(r"\b(why|cause|viral|probability|predict|sales|revenue|likes?|comments?|retention|conversions?)\b", question):
        return {"overview": "These sources only describe observed views and list coverage. " + sources[0]["fact"] + " [1]"}
    asks_for_rank = re.search(r"gain|grew|growth|views?|highest|lowest|most|least|winner|fewest|smallest", question)
    if len(sources) == 1 or not asks_for_rank or re.search(r"\b(when|dates?|time|kab)\b", question):
        return {"overview": " ".join(f"[{i}] {s['label']} — {s['fact']}" for i, s in enumerate(sources, 1))}
    labels = {"view_gain": "view gain", "baseline_views": "baseline views", "followup_views": "follow-up views"}
    if re.search(r"gain|grew|growth", question):
        metric = "view_gain"
    elif "baseline" in question or "initial" in question:
        metric = "baseline_views"
    elif re.search(r"follow[- ]?up|final", question):
        metric = "followup_views"
    else:
        metric = prior_metrics[0] if prior_metrics and prior_metrics[0] in labels else "view_gain"
    unit = labels[metric]
    values = {i: s[metric] for i, s in enumerate(sources, 1) if s.get(metric) is not None}
    if not values:
        return {"overview": f"No measured {unit} in the saved examples. See [1] for the available evidence."}
    low = bool(re.search(r"least|lowest|smallest|fewest", question))
    value = (min if low else max)(values.values())
    leaders = [i for i, n in values.items() if n == value]

    def cite(index):
        source = sources[index - 1]
        when = _date(source["baseline_at"] if metric == "baseline_views" else source["followup_at"])
        if metric == "view_gain":
            when = f"{_date(source['baseline_at'])} to {when}"
        return f"{source['label']} [{index}] ({when})"

    refs = ", ".join(cite(i) for i in leaders)
    return {"overview": f"{'Lowest' if low else 'Highest'} {unit} among {len(values)} measured saved examples: {value:,} · {refs}.",
            "focus": {"metrics": [metric], "leaders": leaders}}


def growth_action(role, sources, focus):
    # Follow the current answer's selected examples, even after renumbering.
    indices = focus.get("leaders") or range(1, len(sources) + 1)
    ref = next((i for i in indices if sources[i - 1].get("view_gain") is not None), None)
    if ref is None:
        return f"Review count availability in [{indices[0]}] before drawing conclusions about growth."
    actions = {
        "Creator": "Review the opening in [{i}] and try two hooks for your own video.",
        "Marketer": "Use [{i}] to shortlist a pilot. Measure tagged visits before increasing spend.",
        "Brand": "Review the title and footage in [{i}] against your brand guidelines before outreach.",
        "Agency": "Show the dated counts in [{i}] alongside coverage and flag gaps in the client brief.",
        "Social media manager": "Review [{i}] for a post idea and schedule a moderation check after publishing.",
        "Researcher": "Audit the two counts in [{i}] and report follow-up coverage before comparing cohorts.",
    }
    return actions.get(role, "Review the dated evidence in [{i}] before acting.").format(i=ref)
