"""Summarise retrieved observations without another model or database call."""
import re
from fractions import Fraction


def video_summary(question, sources):
    if not sources:
        return {}
    q = question.casefold()
    dated = [(i, row) for i, row in enumerate(sources, 1) if row.get("observed")]
    if not dated:
        return {}

    def citation(i):
        return f"[{i}] ({sources[i-1]['observed']})"

    parts = []
    if re.search(r"\b(retention|conversions?|sales|revenue|roi|ctr|watch time|demographics?|profit)\b", q):
        parts.append("The retrieved video counts cannot measure that outcome.")
    if re.search(r"\b(why|caus\w+|kyun|kyu)\b", q):
        parts.append("These observations cannot establish cause.")
    if re.search(r"\b(tone|sentiment|audience|perception)\b", q):
        tones = [f"{row['text_tone']} {citation(i)}" for i, row in dated if row.get("text_tone")]
        parts.append("Title and description tone only: " + (", ".join(tones) or "unavailable")
                     + ". Audience sentiment was not measured.")

    metrics = [k for k in ("views", "likes", "comments", "engagement")
               if re.search(r"\b" + k.rstrip("s") + r"s?\b", q)]
    rate = re.search(r"\b(likes?|comments?) per (?:(100|1,000|1000) )?views?\b", q)
    if rate:
        scale = int((rate[2] or "1").replace(",", ""))
        metrics = [f"{rate[1].rstrip('s')}s per {scale} views"]
    if not metrics and not parts:
        metrics = ["views", "engagement"]

    lowest = bool(re.search(r"\b(lowest|least|fewest|minimum|kam)\b", q))
    leaders = []
    for metric in metrics:
        values = {}
        unit = metric
        for i, row in dated:
            value = row.get(metric)
            if metric == "engagement" or rate:
                fields = ("likes", "comments") if not rate else (metric.split()[0],)
                if not row.get("views") or any(row.get(k) is None for k in fields):
                    continue
                value = Fraction(sum(row[k] for k in fields) * (scale if rate else 100), row["views"])
                if not rate:
                    unit = "likes plus comments per 100 views"
            if value is not None:
                values[i] = value
        if not values:
            parts.append(f"No comparable {unit} observation.")
            continue
        best = (min if lowest else max)(values.values())
        ids = [i for i, value in values.items() if value == best]
        leaders.extend(ids)
        label = "Lowest" if lowest else "Highest"
        if len(values) == 1:
            label = "Only recorded value"
        elif len(ids) > 1:
            label += " (tie)"
        number = f"{float(best):,.2f}" if isinstance(best, Fraction) else f"{best:,}"
        refs = ", ".join(citation(i) for i in ids)
        if len(ids) == 1:
            title = sources[ids[0]-1]["label"]
            refs = (title if len(title) <= 55 else title[:52] + "…") + " " + refs
        parts.append(f"{label} among {len(values)} comparable videos: {number} {unit} {refs}.")
    if len({row["observed"] for _, row in dated}) > 1:
        parts.append("Observation dates differ. These counts do not measure growth.")
    result = {"overview": " ".join(parts)}
    if metrics:
        result["focus"] = {"metrics": metrics, "leaders": list(dict.fromkeys(leaders))}
    return result
