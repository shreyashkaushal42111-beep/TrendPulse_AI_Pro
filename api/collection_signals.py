"""Compare keyword prevalence across two observed mostPopular lists."""
import unicodedata
from collections import defaultdict
from api.models import CollectionSnapshot
from api.trend_service import STOPWORDS

def title_terms(title):
    text = unicodedata.normalize("NFKC", title).casefold()
    text = "".join(c if unicodedata.category(c)[0] in "LMN" else " " for c in text)
    return {word for word in text.split() if len(word) >= 3 and word not in STOPWORDS and not word.isnumeric()}

def evidence(snapshot):
    by_term = defaultdict(list)
    for video in snapshot.videos:
        for term in title_terms(video["title"]):
            by_term[term].append(video)
    return by_term

def collection_report(snapshot_id=None):
    snapshots = CollectionSnapshot.objects.select_related("previous")
    if snapshot_id is not None:
        latest = snapshots.filter(pk=snapshot_id).first()
        if latest is None:
            return None
    else:
        latest = snapshots.first()
    report = {"current":None,"previous":None,"signals":[]}
    if latest is None:
        return report
    previous = latest.previous
    def summary(snapshot):
        return {"id":snapshot.pk,"time":snapshot.captured_at.isoformat(),"size":len(snapshot.videos)}
    report["current"] = summary(latest)
    if previous is None:
        return report
    report["previous"] = summary(previous)
    if not latest.videos or not previous.videos:
        return report
    current, prior = evidence(latest), evidence(previous)
    for term in current.keys() | prior.keys():
        after, before = current.get(term,[]), prior.get(term,[])
        if max(len(after),len(before)) < 2:
            continue
        delta = round(100*(len(after)/len(latest.videos)-len(before)/len(previous.videos)),2)
        if not delta:
            continue
        status = "New to this list" if not before else "Rising" if delta>0 else "Declining"
        report["signals"].append({"term":term,"before":len(before),"after":len(after),"change":delta,
                                  "status":status,"examples":(after or before)[:3],"example_period":"Latest" if after else "Previous"})
    report["signals"].sort(key=lambda row:(-abs(row["change"]),-row["change"],row["term"]))
    return report
