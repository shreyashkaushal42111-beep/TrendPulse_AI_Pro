"""Local, rebuildable vector store for public video metadata; no private briefs are indexed."""
import hashlib
import os
import sqlite3
from functools import lru_cache
from pathlib import Path
import numpy as np
from django.conf import settings

def model_folder():
    return Path(os.getenv("TRENDPULSE_EMBED_DIR",settings.BASE_DIR / ".models" / "all-MiniLM-L6-v2"))

def index_path():
    return Path(os.getenv("TRENDPULSE_INDEX",settings.BASE_DIR / ".models" / "videos.sqlite3"))

@lru_cache(maxsize=1)
def encoder():
    from transformers import AutoTokenizer, AutoModel
    import torch
    torch.set_num_threads(min(torch.get_num_threads(),4))
    return (AutoTokenizer.from_pretrained(model_folder(),local_files_only=True),
            AutoModel.from_pretrained(model_folder(),local_files_only=True).eval())

def embed(texts):
    import torch
    tokenizer, model = encoder()
    with torch.inference_mode():
        batch = tokenizer(texts,padding=True,truncation=True,max_length=128,return_tensors="pt")
        hidden = model(**batch).last_hidden_state
        mask = batch.attention_mask.unsqueeze(-1)
        pooled = (hidden*mask).sum(1)/mask.sum(1).clamp(min=1)
        return torch.nn.functional.normalize(pooled).numpy().astype("float32")

def fingerprint(v):
    return hashlib.sha256(f"{v.title} {v.channel_name} {v.hashtags}".encode()).hexdigest()

def build_index():
    from api.models import YouTubePost
    from ml.themes import update_themes
    rows = list(YouTubePost.objects.only("video_id","title","channel_name","hashtags","collected_date").order_by("pk"))
    index_path().parent.mkdir(exist_ok=True, parents=True)
    with sqlite3.connect(index_path()) as db:
        db.execute("CREATE TABLE IF NOT EXISTS videos (id TEXT PRIMARY KEY, fingerprint TEXT, embedding BLOB)")
        existing = dict(db.execute("SELECT id, fingerprint FROM videos"))
        changed = [v for v in rows if existing.get(v.video_id)!=fingerprint(v)]
        for start in range(0,len(changed),16):
            batch = changed[start:start+16]
            vectors = embed([f"{v.title}. {v.channel_name}. {v.hashtags}" for v in batch])
            db.executemany("INSERT OR REPLACE INTO videos VALUES (?,?,?)",
                [(v.video_id,fingerprint(v),vec.tobytes()) for v,vec in zip(batch,vectors)])
        deleted = set(existing)-{v.video_id for v in rows}
        db.executemany("DELETE FROM videos WHERE id=?",[(key,) for key in deleted])
        update_themes(db, rows)
    return len(rows), len(changed)

def semantic_hits(query, docs):
    if not index_path().is_file() or not model_folder().is_dir():
        return []
    by_id = {v["id"]:v for _,v in docs}
    with sqlite3.connect(index_path()) as db:
        embeddings = [(by_id[k],np.frombuffer(blob,dtype=np.float32)) for k,stamp,blob in
            db.execute("SELECT id,fingerprint,embedding FROM videos") if k in by_id and by_id[k]["stamp"]==stamp]
    if not embeddings:
        return []
    scores = np.stack([vec for _,vec in embeddings]) @ embed([query])[0]
    return [embeddings[i][0] for i in scores.argsort()[::-1] if scores[i]>=0.37][:4]

