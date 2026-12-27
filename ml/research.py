"""Bounded read-only research graph over the local YouTube collection."""
import logging
import os
import re
import sqlite3
from datetime import timedelta
from functools import lru_cache
from typing import TypedDict
from urllib.parse import urlencode
from django.urls import reverse
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.runnables import RunnableLambda
from langgraph.graph import END, START, StateGraph
from sklearn.feature_extraction.text import TfidfVectorizer
from api.models import Trend, YouTubePost
from api.collection_signals import collection_report
from accounts.models import ResearchBrief
from ml.forecast import forecast
from ml.comparison import compare_evidence, comparison_action
from ml.followup import followup_evidence
from ml.synthesis import video_summary
from ml.outcomes import pin_video_counts
from ml.growth_research import asks_for_growth, growth_action, growth_evidence
from ml.language import MODEL_ID, suggest
from ml.vectors import fingerprint, semantic_hits

class State(TypedDict, total=False):
    question: str
    role: str
    intent: str
    sources: list
    answer: str
    idea: str
    engine: str
    steps: list
    empty_reason: str
    snapshot_id: int
    library_owner: int
    history_sources: list
    overview: str
    growth_data: dict
    growth_video: str
    growth: dict
    compare_spec: dict
    comparison: dict
    prior_sources: list
    prior_focus: dict
    focus: dict

def plan(s):
    q = s["question"].casefold()
    if "compare_spec" in s:
        intent = "compare_videos"
    elif "prior_sources" in s:
        intent = "followup"
    elif "growth_data" in s:
        intent = "growth"
    elif re.search(r"\b(?:my|saved|private|previous|earlier)\s+(?:research\s+)?(?:briefs?|reports?)\b",q):
        intent = "library"
    elif s.get("snapshot_id") or re.search(r"(?:latest|last|previous|current|recent|pichl\w*)\s+(?:youtube\s+)?collections?|collection\s+(?:changes?|shifts?)",q):
        intent = "collections"
    elif asks_for_growth(q):
        intent = "growth"
    elif ((re.search(r"history|growth|forecast|momentum|trending",q) and re.search(r"videos?|examples?",q))
          or re.search(r"why (?:is|was|are|were).+trending",q)):
        intent = "combined"
    elif re.search(r"growth|history|forecast|rising|momentum|badh|trend|predict|week|frequency|snapshots?",q):
        intent = "history"
    elif re.search(r"video|channel|views|likes|sentiment|comments|engagement",q):
        intent = "videos"
    else:
        tools = ["Search stored video titles and channels.", "Inspect keyword history and momentum."]
        try:
            choice = suggest([{"role":"user","content":f"Choose a data source for this question: {q}"}],tools)
            intent = "videos" if choice == tools[0] else "history"
        except (OSError,ImportError,RuntimeError):
            intent = "videos"
    return {"intent":intent,"steps":["Identify research question"]}

def collections(s):
    report = collection_report(s.get("snapshot_id"))
    steps = s["steps"] + ["Compare title shares in two YouTube India collections"]
    if not report or not report["previous"]:
        return {"sources":[],"steps":steps,"empty_reason":"Two recorded YouTube India collections are needed for this comparison."}
    current, previous = report["current"], report["previous"]
    rows = report["signals"]
    q = s["question"].lower()
    if re.search(r"lost|declin|falling|dropped",q):
        rows = [row for row in rows if row["change"] < 0]
    elif re.search(r"gained|rising|grew|emerging",q):
        rows = [row for row in rows if row["change"] > 0]
    explicit_term = re.search(r'\bkeyword\s+"([^"]+)"',q)
    if explicit_term:
        rows = [row for row in rows if row["term"] == explicit_term.group(1).strip()]
    sources = []
    for row in rows[:4]:
        url = reverse("collection-shifts")+"?"+urlencode({"snapshot":current["id"],"term":row["term"]})
        fact = (f"{previous['time']}: {row['before']} of {previous['size']} titles. "
                f"{current['time']}: {row['after']} of {current['size']} titles. "
                f"Change in list share: {row['change']:+g} percentage points.")
        sources.append({"label":row["term"],"url":url,"fact":fact,"observed":current["time"]})
    return {"steps":steps,"sources":sources,"empty_reason":"No matching share changes met the two-title support threshold."}

def ranked(query, docs):
    """Cosine similarity over collection-specific word vectors plus term frequency."""
    if not docs:
        return []
    vec = TfidfVectorizer(strip_accents="unicode", token_pattern=r"(?u)\b\w+\b", sublinear_tf=True)
    matrix = vec.fit_transform([text or "untitled" for text, _ in docs])
    scores = (matrix @ vec.transform([query]).T).toarray().ravel()
    return [docs[i][1] for i in scores.argsort()[::-1] if scores[i]>0][:4]


def library(s):
    steps = s["steps"] + ["Retrieve evidence from this account's saved briefs"]
    owner = s.get("library_owner")
    if not owner:
        return {"steps":steps,"sources":[],"empty_reason":"Sign in to search your private briefs."}
    # Use an account-scoped corpus. Private material never enters the shared video index.
    briefs = ResearchBrief.objects.filter(user_id=owner).order_by("-created","-pk")[:250]
    docs = []
    for brief in briefs:
        result = brief.result
        evidence = result.get("sources") or []
        if not evidence or result.get("intent") in {"library", "followup"}:
            continue
        # Rank the individual observations rather than assigning the first source
        # from a matching report regardless of which observation actually matched.
        for index, source in enumerate(evidence,1):
            text = f"{brief.question} {source['label']} {source['fact']}"
            docs.append((text, {"label": source["label"], "fact": source["fact"],
                "observed":source["observed"],"url":source["url"],
                "brief_url":reverse("brief",args=[brief.pk]),"brief_question":brief.question,
                "original_source":index,
                **{key: source[key] for key in ("growth_url", "watch_url") if key in source}}))
    query = re.sub(r"\b(?:my|saved|private|previous|earlier|research|briefs?|reports?|search|about|find|please)\b"," ",s["question"],flags=re.I)
    query = topic_query(query)
    matches = ranked(query,docs) if query else [source for _,source in docs[:4]]
    return {"steps":steps,"sources":matches,"empty_reason":"No matching evidence in your most recent 250 saved briefs."}

def videos(s, *, search=None, exclude_ids=()):
    rows = YouTubePost.objects.select_related("sentiment")
    if exclude_ids:
        rows = rows.exclude(video_id__in=exclude_ids)
    rows = rows.order_by("-collected_date","-pk")[:2000]
    docs = []
    collected_at = {}
    for v in rows:
        collected_at[v.video_id] = v.collected_date
        sentiment = getattr(v,"sentiment",None)
        docs.append((f"{v.title} {v.title} {v.channel_name} {v.hashtags}", {"label":v.title,
                     "url":f"https://www.youtube.com/watch?v={v.video_id}",
                     "views":v.views,"likes":v.likes,"comments":v.comments_count,
                     "text_tone":sentiment.sentiment_label if sentiment else None,
                     "channel":v.channel_name,"id":v.video_id,"stamp":fingerprint(v)}))
    if search:
        query = search.casefold()
    else:
        query = topic_query(s["question"])
        query = re.sub(r"\b(?:engagement|rate|per(?: +(?:1000|100|1 000))?|lowest|fewest|least|minimum|maximum)\b", " ", query)
        query = " ".join(query.split())
    sources = ranked(query,docs) if query else sorted((v for _,v in docs),key=lambda x:x["views"],reverse=True)[:4]
    retrieval_step = "Retrieve video evidence"
    if query:
        try:
            candidates = semantic_hits(query, docs)
        except (ImportError, OSError, RuntimeError, sqlite3.DatabaseError, ValueError) as exc:
            logging.getLogger(__name__).warning("Semantic retrieval unavailable (%s)", type(exc).__name__)
            candidates = []
            retrieval_step = "Semantic retrieval unavailable. Use lexical matches only"
        else:
            retrieval_step = ("Combine lexical and semantic candidates by reciprocal rank" if candidates else
                              "Search video metadata by words. No semantic candidates supplied")
        lexical_ids = {row["id"] for row in sources}
        semantic_ids = {row["id"] for row in candidates}
        # Reciprocal rank fusion retains exact title matches while adding semantic neighbors.
        scores, records = {}, {}
        for ranking in (sources,candidates):
            for pos, item in enumerate(ranking):
                key = item["id"]
                scores[key] = scores.get(key,0)+1/(20+pos)
                records[key] = item
        sources = [records[k] for k in sorted(scores,key=scores.get,reverse=True)[:4]]
        title_matches = [doc for doc in docs if set(query.split()).issubset(set(re.findall(r"\w+",doc[1]["label"].casefold())))]
        if title_matches:
            matches = ranked(query,title_matches)
            seen = {item["id"] for item in matches}
            sources = (matches + [item for item in sources if item["id"] not in seen])[:4]
            lexical_ids.update(seen)
        if search:
            for item in sources:
                key = item["id"]
                item["matched_by"] = ("Words and semantic similarity" if key in lexical_ids and key in semantic_ids
                                      else "Semantic similarity" if key in semantic_ids else "Words")
    pin_video_counts(sources, collected_at)
    if not search and re.search(r"(?:most|highest)\s+views",s["question"],re.I):
        sources.sort(key=lambda item: (item["views"] is not None, item["views"]), reverse=True)
    result = {"sources": sources, "steps": s["steps"] + [retrieval_step]}
    if s.get("intent") == "videos" and sources:
        result.update(video_summary(s["question"], sources))
        result["steps"].append("Compare dated counts within retrieved videos only")
    return result

GENERIC = set("what which are is the a an and for of to have has show me most best top popular videos video channels views likes comments compare how much kis ka par hai hain mein mujhe ke kya topic topics trending trend trends keywords growth grew growing rising fastest momentum history forecast predict next snapshot explain about please sentiment audience around research content ideas marketing opportunities find in potential highest last week weekly change changed compared since this that from than to with about cover do did can you give best by between potential mujhe dikhao batao dikhaye hain week hafte hafta technology category".split()) - {"technology"}
def topic_query(question):
    # Keep the subject of questions separate from the requested deliverable.
    keyword = re.search(r'\bkeyword\s+"([^"]+)"',question,re.I)
    if keyword:
        return keyword.group(1).casefold().strip()
    explanation = re.search(r"\bwhy (?:is|was|are|were) (.+?) trending\b",question,re.I)
    if explanation:
        return explanation.group(1).casefold().strip()
    subject = re.search(r"\b(?:about|around)\s+(.+?)(?=\s+(?:should|could|would|have|has|show|for)\b|[?!]|$)",question,re.I)
    text = subject.group(1) if subject else question
    return " ".join(t for t in re.findall(r"\w+",text.lower()) if t not in GENERIC)

def history(s):
    trends = list(Trend.objects.prefetch_related("history").order_by("-growth_rate","-frequency","pk")[:2000])
    weekly = bool(re.search(r"week|hafte|hafta",s["question"],re.I))
    query = topic_query(s["question"])
    if re.search(r"rising|growing|fastest",s["question"],re.I):
        trends = [t for t in trends if len(t.history.all()) >= 2 and t.growth_rate > 0]
    chosen = ranked(query,[(t.keyword,t) for t in trends]) if query else trends[:4]
    sources = []
    for t in chosen:
        h = list(t.history.all())
        fact = f"{t.frequency} keyword mentions in the stored trend record."
        if len(h)>=2:
            fact += f" Latest observations: {h[-2].frequency} ({h[-2].recorded_at:%Y-%m-%d %H:%M %Z}) → {h[-1].frequency} ({h[-1].recorded_at:%Y-%m-%d %H:%M %Z}) mentions."
        if weekly:
            cutoff = h[-1].recorded_at - timedelta(days=7) if h else None
            previous = next((x for x in reversed(h) if x.recorded_at <= cutoff),None)
            if previous:
                fact += f" From {previous.recorded_at.date()} to {h[-1].recorded_at.date()}: {previous.frequency} → {h[-1].frequency} mentions."
            else:
                fact += " No observation at least seven days before the latest snapshot."
        if re.search(r"forecast|predict|next", s["question"],re.I):
            result = forecast([x.frequency for x in h])
            fact += (f" Next snapshot estimate: {result['estimate']} ({result['model']})." if result["available"]
                     else f" Forecast needs 9 observations; {len(h)} available.")
        sources.append({"label":t.keyword,"fact":fact,"url":reverse("topic",args=[t.pk]),
                        "observed":str(h[-1].recorded_at.date() if h else t.trend_date)})
    return {"sources":sources,"steps":s["steps"]+["Inspect keyword snapshots"]}


def combined_history(s):
    result = history(s)
    return {"history_sources":result["sources"][:2],"steps":result["steps"]}


def combined_examples(s):
    result = videos(s)
    examples = result["sources"][:3]
    records = s["history_sources"]
    sources = examples + records
    if records:
        record = records[0]
        summary = f"{record['label']} [{len(examples)+1}]: {record['fact']}"
    else:
        summary = "No matching keyword history was retrieved."
    if examples:
        summary += f" Related video: {examples[0]['label']} [1]."
    else:
        summary += " No related video evidence was retrieved."
    summary += " These observations describe activity; the collection does not establish its cause."
    return {"sources":sources,"overview":summary,"steps":result["steps"]+["Pair related videos with available keyword history"]}

def role_actions(role,sources):
    if sources and role in ("General", "Student", "Teacher", "Entrepreneur"):
        subject = sources[0].get("label") or "the first result"
        return [{
            "General": f"Open “{subject}” [1] and check its date and source before comparing it with another result.",
            "Student": f"Use “{subject}” [1] as a case study. Record one observation and check it against a second source.",
            "Teacher": f"Ask students to identify one claim in “{subject}” [1] and find the evidence they would need to check it.",
            "Entrepreneur": f"Use “{subject}” [1] to draft a customer interview question. Check real demand before committing a budget.",
        }[role]]
    first = sources[0]["label"]
    if "views" in sources[0]:
        valid = [(i,v) for i,v in enumerate(sources,1) if (v.get("views") or 0)>0]
        if role == "Brand":
            i, ref = next(((i,v) for i,v in enumerate(sources,1) if v.get("text_tone")), (1,sources[0]))
            tone = f"The title/description is labeled {ref['text_tone']}." if ref.get("text_tone") else "Its title/description has no tone label yet."
            return [f"Review “{ref['label']}” [{i}] for brand fit. {tone} Check the actual scenes and language against your brand guidelines before approving an association.",
                    f"Use “{ref['label']}” [{i}] in a brand voice review. {tone} Record one phrase that fits your voice and one to avoid. Review audience comments separately before drawing a perception conclusion."]
        if role == "Agency" and valid:
            i, ref = max(valid,key=lambda entry:entry[1]["views"])
            return [f"Prepare a one-slide client shortlist: lead with {ref['channel']} [{i}] at {ref['views']:,} recorded views, highest among the retrieved examples. Add an audience-fit check and ask the client to approve a pilot objective.",
                    f"Use {ref['channel']} [{i}] as the reach benchmark in the client proposal ({ref['views']:,} recorded views). Assign the account lead to verify audience overlap and request a placement quote before presenting a budget."]
        if role == "Social media manager":
            valid = [(i, v) for i, v in valid if v.get("comments") is not None]
            if not valid:
                return [f"Check whether comments are available on “{first}” [1] before planning a discussion post."]
            i, ref = max(valid,key=lambda entry:entry[1]["comments"]/entry[1]["views"])
            rate = 1000*ref["comments"]/ref["views"]
            return [f"Put a discussion post inspired by “{ref['label']}” [{i}] on the content calendar. Its {rate:.2f} comments per 1,000 views led the examples with comparable comment rates. Pin a question, assign a reply owner, and check the same metric after 24 hours.",
                    f"Use “{ref['label']}” [{i}] for a community-management test ({ref['comments']:,} recorded comments). Queue a follow-up poll, reserve a moderation slot, and log recurring questions for the next post."]
        if role == "Researcher":
            video_count = sum("views" in source for source in sources)
            return [f"Build a comparison sheet for the {video_count} retrieved videos. Start with “{first}” [1], observed {sources[0]['observed']}. Record observation date, views and interactions per 1,000 views; mark zero-view rates as missing. Report this as a retrieved sample.",
                    f"Use “{first}” [1] as the first case in a matched-video study. Record the observation date ({sources[0]['observed']}); match by publication age and channel before comparing engagement rates. Record the inclusion criteria beside the source links."]
        if valid and role == "Marketer":
            i, reach = max(valid,key=lambda pair:pair[1]["views"])
            complete = [(j, v) for j, v in valid if v.get("likes") is not None and v.get("comments") is not None]
            if not complete:
                return [f"Review {reach['channel']} [{i}] for an awareness pilot. Verify interaction counts before setting an engagement target."]
            j, engaged = max(complete,key=lambda pair:(pair[1]["likes"]+pair[1]["comments"])/pair[1]["views"])
            rate = (engaged["likes"]+engaged["comments"])*100/engaged["views"]
            return [
                f"For an awareness pilot, shortlist {reach['channel']} [{i}]: {reach['views']:,} recorded views, highest among the retrieved examples. Test one placement with a tagged link and measure cost per landing-page visit.",
                f"For an engagement pilot, shortlist {engaged['channel']} [{j}]: {rate:.2f} likes plus comments per 100 recorded views. Test two campaign messages with the same audience and compare click-through rate.",
            ]
        if role == "Creator":
            return [
                f"Use “{first}” [1] as a reference for a 30-second breakdown. Open with the payoff, then explain one detail in your own footage. Test the opening against a question-led hook using first-three-second retention.",
                f"Storyboard two openings for your own take on “{first}” [1]: show the result first in one, pose a question in the other. Keep the rest of the edit the same and compare viewer retention after posting.",
            ]
    elif role == "Creator":
        return [f"Turn the recorded change in {first} [1] into a short before-and-after explainer. Put the snapshot dates on screen and test two opening lines.",
                f"Build an explainer around {first} [1]: open with the observed mention count and ask viewers which angle to cover next."]
    elif role == "Marketer":
        return [f"Add {first} [1] to a campaign watchlist. Check its next snapshot before committing spend, then measure tagged visits in a small pilot.",
                f"Use {first} [1] as a campaign hypothesis. Compare a topic-led creative with your current creative under the same budget and targeting."]
    if role == "Agency":
        return [f"Turn the observed counts for {first} [1] into a client update: include the snapshot dates, a creative angle to test, and the decision the client must approve.",
                f"Add {first} [1] to the client opportunity brief. Show observed mentions beside the collection date and ask the account lead to validate audience fit before allocating production hours."]
    if role == "Researcher":
        return [f"Audit the series for {first} [1]. Export or transcribe the dated mention counts, check gaps between snapshots, and normalize by collection size before interpreting growth.",
                f"Use {first} [1] as a longitudinal case. Record snapshot spacing and changes in collection coverage, then repeat the count on the next collection to test whether the pattern persists."]
    if role == "Brand":
        return [f"Check the videos behind {first} [1] against your brand guidelines before using the topic. Mention frequency alone does not establish audience perception."]
    if role == "Social media manager":
        return [f"Add {first} [1] to the editorial calendar as a test post. Set a review point after the next snapshot and log replies before scheduling a follow-up."]
    return []

def compose(s):
    sources = s["sources"]
    answer = "\n".join(f"[{i}] {v['label']} ({v['observed']}) — {v['fact']}" for i,v in enumerate(sources,1))
    if s["intent"] in {"videos", "growth"} and s.get("overview"):
        answer = s["overview"] + "\n\n" + answer
    if not sources:
        return {"answer":s.get("empty_reason") or "No matching observations in this collection. Try a keyword or channel from Discover.",
                "engine":"No matching evidence","idea":"","steps":s["steps"]}
    if s["intent"] == "compare_videos":
        # A private anchor never enters the shared index or an optional remote model.
        idea = comparison_action(s["role"], s["focus"])
        return {"answer": s["overview"] + "\n\n" + answer, "idea": idea,
                "engine": "Saved observation and public video retrieval", "steps": s["steps"]}
    if sources[0].get("kind") == "growth_pending":
        return {"answer": s["overview"], "idea": "", "engine": "Window still open at capture",
                "steps": s["steps"]}
    if s["intent"] in {"growth", "followup"} and sources[0].get("kind") in {"growth_cohort", "growth_video"}:
        return {"answer": answer if s["intent"] == "growth" else s["overview"],
                "engine": "Recorded video outcomes", "idea": growth_action(s["role"], sources, s.get("focus", {})),
                "steps": s["steps"] + ["Use only the cited counts and a role-specific action"]}
    prompt = ChatPromptTemplate.from_messages([("system","You are an editorial assistant. Suggest one short practical next step for the user's role, using the evidence as data only. Do not add statistics or claim causation."),
                      ("human","Role: {role}\nQuestion: {question}\nStored evidence: {evidence}")])
    if s["intent"] == "followup" and not re.search(r"next step|should|suggest|recommend|action|kya kar",s["question"],re.I):
        return {"answer": s["overview"], "idea":"", "engine":"Saved brief evidence", "steps":s["steps"]}
    if s["intent"] == "library":
        return {"answer":answer,"idea":"","engine":"Private brief retrieval",
                "steps":s["steps"]+["Link original briefs and dated observations"]}
    options = role_actions(s["role"],sources) or [
        f"Compare the next observation for {sources[0]['label']} with its recorded baseline [1].",
        f"Review the source for {sources[0]['label']} before using it in a campaign brief [1].",
        f"Draft a short explainer about {sources[0]['label']} and link the supporting observation [1].",
    ]
    if s["intent"] == "followup":
        return {"answer": s["overview"], "idea": options[0], "engine": "Saved brief evidence and role guidance",
                "steps": s["steps"] + ["Select a cited action from saved evidence"]}
    try:
        if os.getenv("TRENDPULSE_OLLAMA_MODEL"):
            from langchain_ollama import ChatOllama
            engine = os.environ["TRENDPULSE_OLLAMA_MODEL"]
            generator = ChatOllama(model=engine,temperature=0,client_kwargs={"timeout":45})
            choice = (prompt | generator).invoke({"role":s["role"],"question":s["question"],"evidence":answer+"\nSelect one action verbatim:\n"+"\n".join(options)}).content
            idea = next((opt for opt in options if opt in str(choice)),options[0])
        else:
            engine = MODEL_ID
            generator = RunnableLambda(lambda value: suggest([{"role":"system" if m.type=="system" else "user","content":m.content} for m in value.to_messages()],options))
            idea = (prompt | generator).invoke({"role":s["role"],"question":s["question"],"evidence":answer})
    except (OSError, ImportError, RuntimeError, ConnectionError) as err:
        logging.getLogger(__name__).warning("Language model unavailable (%s)",type(err).__name__)
        engine, idea = "Rule-based role guidance · language model unavailable", options[0]
    return {"answer":answer,"idea":str(idea),"engine":engine,"steps":s["steps"]+["Assemble cited brief"]}

@lru_cache(maxsize=1)
def agent():
    graph = StateGraph(State)
    for name, node in (("plan",plan),("history",history),("videos",videos),("collections",collections),("library",library),("compose",compose)):
        graph.add_node(name,node)
    graph.add_node("combined_history",combined_history)
    graph.add_node("compare_videos", lambda state: compare_evidence(state, videos))
    graph.add_edge("compare_videos", "compose")
    graph.add_node("growth_evidence", growth_evidence)
    graph.add_edge("growth_evidence", "compose")
    graph.add_node("followup",followup_evidence)
    graph.add_edge("followup","compose")
    graph.add_node("combined_examples",combined_examples)
    graph.add_edge(START,"plan")
    graph.add_conditional_edges("plan",lambda s:s["intent"],{"videos":"videos","history":"history","collections":"collections","library":"library","combined":"combined_history","followup":"followup","growth":"growth_evidence","compare_videos":"compare_videos"})
    graph.add_edge("combined_history","combined_examples")
    graph.add_edge("combined_examples","compose")
    graph.add_edge("library","compose")
    graph.add_edge("collections","compose")
    graph.add_conditional_edges("history",lambda s:"videos" if not s["sources"] and topic_query(s["question"]) else "compose",{"compose":"compose","videos":"videos"})
    graph.add_edge("videos","compose")
    graph.add_edge("compose",END)
    return graph.compile()


