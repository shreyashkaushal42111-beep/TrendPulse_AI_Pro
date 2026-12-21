"""Answer bounded follow-ups over the selected private brief's saved evidence."""
import re


def followup_evidence(state):
    question = state["question"].casefold()
    sources = state["prior_sources"]
    steps = state["steps"] + ["Inspect the dated observations saved with the previous answer"]
    result = {"steps": steps, "sources": sources}
    previous = state.get("prior_focus", {})
    refs = [int(n) for n in re.findall(r"(?:\bsource\s*#?\s*|\[)([0-9]+)", question)]
    if not refs and re.search(r"\b(that (?:one|video|source)|the winner|us video)\b", question):
        refs = previous.get("leaders", [])
    if refs:
        if any(i < 1 or i > len(sources) for i in refs):
            return {**result, "sources": [], "empty_reason": "That source number is outside the previous answer. Open its Sources tab to choose a listed number."}
        sources = [sources[i-1] for i in dict.fromkeys(refs)]
        result["sources"] = sources
    if not sources:
        return {**result, "empty_reason": "The previous answer has no saved observations to use for this follow-up."}
    if previous:
        selected = list(dict.fromkeys(refs)) if refs else list(range(1, len(sources) + 1))
        result["focus"] = {"metrics": previous.get("metrics", []),
                           "leaders": [i for i, original in enumerate(selected, 1)
                                       if original in previous.get("leaders", [])]}

    if all(s.get("kind") in {"growth_cohort", "growth_video", "growth_pending"} for s in sources):
        from ml.growth_research import growth_followup
        return {**result, **growth_followup(question, sources, previous.get("metrics", []))}

    if re.search(r"\b(retention|conversions?|revenue|roi|demographics?|watch time|profit|sales|ctr)\b", question):
        summary = "These saved observations do not measure that outcome. The Sources tab shows the metrics available for this comparison."
    elif re.search(r"\b(why|caused?|causes?|kyu|kyun)\b", question):
        summary = "These observations establish what was recorded. They do not establish the cause. " + cite(sources[0], 1)
    elif re.search(r"\b(when|date|dates|kab)\b", question):
        summary = " ".join(f"{s['label']} [{i}] was observed on {s['observed']}." for i, s in enumerate(sources, 1))
    elif (re.search(r"\b(views?|comments?|likes?|engagement)\b", question)
          or previous.get("metrics") and re.search(r"\b(lowest|least|fewest|highest|most|minimum|maximum)\b", question)):
        metrics = [key for key in ("views", "likes", "comments") if re.search(r"\b" + key[:-1] + r"s?\b", question)]
        if "engagement" in question:
            metrics.append("engagement")
        rate = re.search(r"\b(likes?|comments?)\s+per\s+(?:(100|1,000|1000)\s+)?views?\b", question)
        if rate:
            metrics = [rate.group(1).rstrip("s") + "s per " + (rate.group(2) or "1").replace(",", "") + " views"]
        metrics = metrics or previous.get("metrics", [])
        lowest = bool(re.search(r"\b(lowest|least|fewest|kam|minimum)\b", question))
        statements = []
        leader_ids = []
        for metric in metrics:
            ranked = []
            for i, source in enumerate(sources, 1):
                value = source.get(metric)
                if " per " in metric and source.get("views"):
                    count, scale, _ = metric.replace(" per ", " ").split()
                    if source.get(count) is not None:
                        value = int(scale) * source[count] / source["views"]
                if metric == "engagement" and source.get("views") and source.get("likes") is not None and source.get("comments") is not None:
                    value = 100 * (source["likes"] + source["comments"]) / source["views"]
                if value is not None:
                    ranked.append((value, i))
            if ranked:
                value = (min if lowest else max)(v for v, _ in ranked)
                leaders = ", ".join(f"{sources[i-1]['label']} [{i}] ({sources[i-1]['observed']})" for v, i in ranked if v == value)
                leader_ids.extend(i for v, i in ranked if v == value)
                unit = "likes plus comments per 100 views" if metric == "engagement" else metric
                statements.append(f"{'Lowest' if lowest else 'Highest'} among {len(ranked)} comparable sources: {leaders} ({value:,.2f} {unit}).")
            else:
                statements.append(f"The saved sources have no comparable numeric {metric} field.")
        summary = " ".join(statements)
        result["focus"] = {"metrics": metrics, "leaders": list(dict.fromkeys(leader_ids))}
    else:
        summary = " ".join(cite(s, i) for i, s in enumerate(sources, 1))
    return {**result, "overview": summary}


def cite(source, index):
    return f"{source['label']} [{index}] ({source['observed']}): {source['fact']}"
