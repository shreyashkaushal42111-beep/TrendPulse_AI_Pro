"""Group the latest indexed videos by semantic similarity for the discovery workspace."""
from collections import Counter, defaultdict
from hashlib import sha256
import json
from math import log
import sqlite3

import numpy as np
from sklearn.cluster import AgglomerativeClustering

from api.collection_signals import title_terms


def update_themes(db, rows):
    # Bound the pairwise clustering cost. The full index remains available to search.
    recent = sorted(rows, key=lambda row: (row.collected_date, row.pk), reverse=True)[:2000]
    by_id = {row.video_id: row for row in recent}
    items = [(by_id[key], stamp, blob) for key, stamp, blob in
             db.execute("SELECT id, fingerprint, embedding FROM videos ORDER BY id") if key in by_id]
    db.execute("CREATE TABLE IF NOT EXISTS theme_catalog (id INTEGER PRIMARY KEY, signature TEXT, body TEXT)")
    signature = sha256(json.dumps([(row.video_id, row.pk, stamp) for row, stamp, _ in items]).encode()).hexdigest()
    previous = db.execute("SELECT signature FROM theme_catalog WHERE id = 1").fetchone()
    if previous and previous[0] == signature:
        return

    groups = []
    if len(items) >= 2:
        vectors = np.stack([np.frombuffer(blob, dtype=np.float32) for _, _, blob in items])
        labels = AgglomerativeClustering(n_clusters=None, distance_threshold=0.32,
                                         metric="cosine", linkage="complete").fit_predict(vectors)
        members = defaultdict(list)
        terms = [title_terms(row.title) for row, _, _ in items]
        corpus_counts = Counter(term for words in terms for term in words)
        for idx, label in enumerate(labels):
            members[int(label)].append(idx)

        for indices in members.values():
            if len(indices) < 2:
                continue
            # Pick the title nearest the group centroid as an actual example.
            centroid = vectors[indices].mean(axis=0)
            indices.sort(key=lambda idx: -float(vectors[idx] @ centroid))
            representative = items[indices[0]][0]
            counts = Counter(term for idx in indices for term in terms[idx])
            def distinctiveness(term):
                return counts[term] * (1 + log((1 + len(items)) / (1 + corpus_counts[term])))
            descriptors = sorted((term for term in counts if counts[term] >= 2),
                                 key=lambda term: (-distinctiveness(term), term))[:3]
            group_members = [items[idx][0] for idx in indices]
            key = sha256(json.dumps(sorted(row.video_id for row in group_members)).encode()).hexdigest()[:24]
            groups.append({"id": key, "label": " · ".join(descriptors) or representative.title,
                           "example": representative.title, "count": len(indices),
                           "videos": [{"pk": row.pk, "title": row.title, "channel": row.channel_name}
                                      for row in group_members]})
    groups.sort(key=lambda group: (-group["count"], group["label"], group["id"]))
    payload = {"indexed": len(items), "groups": groups}
    db.execute("INSERT OR REPLACE INTO theme_catalog VALUES (1, ?, ?)", (signature, json.dumps(payload)))


def read_catalog(path):
    if not path.is_file():
        return None
    with sqlite3.connect(path.as_uri() + "?mode=ro", uri=True) as db:
        if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='theme_catalog'").fetchone():
            return None
        row = db.execute("SELECT body FROM theme_catalog WHERE id = 1").fetchone()
    return json.loads(row[0]) if row else None
