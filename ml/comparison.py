"""Compare one saved observation with a fresh retrieval from public video metadata."""
from fractions import Fraction

from django.urls import reverse

METRICS = {
    "views": "Views",
    "likes": "Likes",
    "comments": "Comments",
    "engagement": "Likes + comments per 100 views",
}


def video_choices(sources):
    """Keep original one-based citations when a brief mixes video and history sources."""
    required = ("id", "observed", "url", "label", "fact")
    return [(i, s) for i, s in enumerate(sources, 1)
            if all(isinstance(s.get(k), str) and s[k] for k in required) and "views" in s]


def value_for(row, metric):
    if metric != "engagement":
        return row.get(metric)
    if not row.get("views") or row.get("likes") is None or row.get("comments") is None:
        return None
    return Fraction(100 * (row["likes"] + row["comments"]), row["views"])


def display(value):
    if value is None:
        return "Unavailable"
    if isinstance(value, Fraction):
        if 0 < value < Fraction(1, 100):
            return "<0.01"
        return f"{float(value):,.2f}"
    return f"{value:,}"


def compare_evidence(state, retrieve):
    spec = state["compare_spec"]
    saved = state["prior_sources"]
    index = spec["source"]
    original = saved[index - 1]
    baseline = {**original, "brief_url": reverse("brief", args=[spec["parent_id"]]),
                "original_source": index}
    baseline.pop("matched_by", None)
    excluded = {s["id"] for s in saved if s.get("id")}
    result = retrieve(state, search=spec["query"], exclude_ids=excluded)
    sources = [baseline, *result["sources"][:3]]
    metric = spec["metric"]
    unit = METRICS[metric]
    values = [value_for(s, metric) for s in sources]
    rows = [{"ref": i, "value": display(value), "date": s["observed"].split("T", 1)[0],
             "label": s["label"], "url": s["url"], "available": value is not None}
            for i, (s, value) in enumerate(zip(sources, values), 1)]
    available = {i: v for i, v in enumerate(values, 1) if i > 1 and v is not None}
    leaders = []
    first = values[0]
    summary = f"{unit} · Saved [1] ({rows[0]['date']}): {display(first)}."
    if len(sources) == 1:
        summary += " No additional matches outside the parent brief. Try a different title or channel."
    elif not available:
        summary += " No retrieved example has a usable value for this metric."
    else:
        best = max(available.values())
        peers = [i for i, v in available.items() if v == best]
        citations = ", ".join(f"[{i}] ({rows[i-1]['date']})" for i in peers)
        label = "Only measured match" if len(available) == 1 else f"Highest among {len(available)} measured matches"
        if len(peers) > 1:
            label += " (tie)"
        summary += f" {label}: {display(best)} {citations}."
        if first is None:
            summary += " The saved value is unavailable, so no difference can be calculated."
        else:
            delta = best - first
            if delta:
                direction = "higher" if delta > 0 else "lower"
                difference_unit = unit.lower() if metric != "engagement" else "interactions per 100 views"
                summary += f" Difference from [1]: {display(abs(delta))} {difference_unit} {direction}."
            else:
                summary += " The saved value and highest search result are equal."
            leaders = ([1] if first >= best else []) + (peers if best >= first else [])
    if len(sources) > 1:
        summary += " This comparison covers different videos and cannot establish growth."
    return {
        "sources": sources, "overview": summary,
        "focus": {"metrics": [metric], "leaders": leaders},
        "comparison": {"metric": metric, "unit": unit, "query": spec["query"], "rows": rows,
                       "matched": len(sources) - 1, "measured": len(available)},
        "steps": result["steps"] + [
            f"Keep parent source {index} unchanged as [1] and exclude the parent's videos from search",
            "Compare up to three distinct retrieved videos using measured counts only",
        ],
    }


def comparison_action(role, focus):
    """Suggestions refer to a measured example, never to an inferred business outcome."""
    leaders = focus["leaders"]
    if not leaders:
        return ""
    actions = {
        "Creator": "Compare the opening of {ref} with your script. Try one alternative hook and record retention separately.",
        "Marketer": "Use {ref} as a pilot candidate. Set up tagged visits before assessing conversions.",
        "Brand": "Check {ref} against brand guidelines. Review the footage and channel context before outreach.",
        "Agency": "Show {ref} with its observation date in the client shortlist. Verify audience overlap before proposing spend.",
        "Social media manager": "Review the discussion format in {ref}. Plan a moderated post and track replies.",
        "Researcher": "Match {ref} by publication age and channel size before generalising beyond this sample.",
    }
    refs = ", ".join(f"[{i}]" for i in leaders)
    return actions.get(role, "Review the observations in {ref} before acting.").format(ref=refs)
