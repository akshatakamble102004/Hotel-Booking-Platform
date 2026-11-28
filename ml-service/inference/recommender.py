"""Hybrid hotel recommender: content-based (TF-IDF cosine) + item-item collaborative filtering + aspect score.

    score = wc * content + wf * collaborative + wa * aspect,  wc + wf + wa = 1

Cold start (fewer than MIN_RATINGS ratings by the user): collaborative filtering is not used and
its weight is redistributed to content and aspect scores.
"""
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from settings import ASPECTS

WARM_WEIGHTS = {"content": 0.45, "collaborative": 0.30, "aspect": 0.25}
COLD_WEIGHTS = {"content": 0.60, "collaborative": 0.0, "aspect": 0.40}
MIN_RATINGS = 2
MODEL_VERSION = "hybrid-recommender-1.0"

# Traveller interests expressed in the vocabulary used by hotel descriptions/amenities.
INTEREST_TERMS = {
    "food": "restaurant breakfast dining street food cafe", "culture": "temple museum old town historic heritage art gallery",
    "history": "historic heritage old town museum", "shopping": "shopping mall market", "nightlife": "bar rooftop nightlife",
    "nature": "garden park river green", "relaxation": "spa pool garden quiet", "fitness": "gym pool",
    "business": "business district co-working work desk", "family": "family room pool", "sightseeing": "temple river view tour",
    "photography": "view river rooftop", "budget": "budget value",
}


def price_band(price):
    if price is None:
        return ""
    return "price_budget" if price < 3000 else "price_mid" if price < 6000 else "price_premium"


def hotel_document(h):
    parts = [h.get("name", ""), h.get("description", ""), h.get("neighbourhood", ""), " ".join(h.get("amenities") or []),
             " ".join(f"room_{t}" for t in (h.get("room_types") or [])), price_band(h.get("min_price"))]
    return " ".join(p for p in parts if p).lower()


def user_document(p):
    parts = [p.get("preferred_area") or "", " ".join(p.get("facilities") or [])]
    if p.get("room_type"):
        parts.append(f"room_{p['room_type']}")
    parts += [INTEREST_TERMS.get(i, i) for i in (p.get("interests") or [])]
    if p.get("budget_max"):
        parts.append(price_band((float(p.get("budget_min") or 0) + float(p["budget_max"])) / 2))
    return " ".join(x for x in parts if x).lower()


def budget_fit(h, p):
    lo, hi, price = p.get("budget_min"), p.get("budget_max"), h.get("min_price")
    if price is None or (lo is None and hi is None):
        return 0.5
    lo, hi = float(lo or 0), float(hi or 1e12)
    if lo <= price <= hi:
        return 1.0
    gap = (price - hi) / hi if price > hi else (lo - price) / max(lo, 1)
    return float(max(0.0, 1 - 2 * gap))


def calculate_content_similarity(hotels, prefs):
    """TF-IDF cosine between the traveller's preference profile and each hotel, blended with budget fit."""
    user_doc = user_document(prefs)
    docs = [hotel_document(h) for h in hotels]
    if not user_doc.strip():
        cos = np.zeros(len(hotels))
    else:
        vec = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True).fit(docs + [user_doc])
        cos = cosine_similarity(vec.transform([user_doc]), vec.transform(docs)).ravel()
        cos = cos / cos.max() if cos.max() > 0 else cos
    fit = np.array([budget_fit(h, prefs) for h in hotels])
    return 0.7 * cos + 0.3 * fit


def calculate_collaborative_score(hotels, ratings, user_id):
    """Item-item collaborative filtering on mean-centred ratings; returns (scores in [0,1] or None, n_user_ratings)."""
    ids = [h["id"] for h in hotels]
    users = sorted({r["user_id"] for r in ratings} | {user_id})
    ui, hi = {u: i for i, u in enumerate(users)}, {h: i for i, h in enumerate(ids)}
    m = np.zeros((len(users), len(ids)))
    for r in ratings:
        if r["hotel_id"] in hi:
            m[ui[r["user_id"]], hi[r["hotel_id"]]] = r["rating"]
    mask = m > 0
    user_row = m[ui[user_id]]
    n_rated = int((user_row > 0).sum())
    if n_rated < MIN_RATINGS:
        return None, n_rated
    means = np.where(mask.sum(1) > 0, m.sum(1) / np.maximum(mask.sum(1), 1), 0)
    centred = np.where(mask, m - means[:, None], 0.0)
    sim = cosine_similarity(centred.T)
    np.fill_diagonal(sim, 0)
    rated = np.where(user_row > 0)[0]
    dev = centred[ui[user_id], rated]
    scores = []
    for j in range(len(ids)):
        w = sim[j, rated]
        denom = np.abs(w).sum()
        pred = means[ui[user_id]] + (w @ dev / denom if denom > 1e-9 else 0.0)
        scores.append(float(np.clip((pred - 1) / 4, 0, 1)))
    return np.array(scores), n_rated


def calculate_aspect_score(hotels, aspect_weights):
    """Weighted mean of the hotel's aspect scores (1-5 -> 0-1) using the traveller's aspect importance."""
    weights = {a: float((aspect_weights or {}).get(a, 1)) for a in ASPECTS}
    total_w = sum(weights.values()) or 1.0
    out = []
    for h in hotels:
        aspects = h.get("aspect_scores") or {}
        fallback = h.get("avg_rating") or 3.0
        s = sum(weights[a] * aspects.get(a, fallback) for a in ASPECTS) / total_w
        out.append(float(np.clip((s - 1) / 4, 0, 1)))
    return np.array(out)


def calculate_hybrid_score(content, collaborative, aspect, weights):
    collab = collaborative if collaborative is not None else np.zeros_like(content)
    return weights["content"] * content + weights["collaborative"] * collab + weights["aspect"] * aspect


def _reasons(h, p, collab_score):
    reasons = []
    if budget_fit(h, p) == 1.0 and p.get("budget_max"):
        reasons.append("Matches your budget")
    if p.get("preferred_area") and p["preferred_area"].lower() in (h.get("neighbourhood") or "").lower():
        reasons.append("Matches your preferred location")
    if p.get("room_type") and p["room_type"] in (h.get("room_types") or []):
        reasons.append(f"Offers your preferred {p['room_type']} room")
    if p.get("travellers") and (h.get("max_capacity") or 0) >= p["travellers"]:
        reasons.append(f"Rooms for {p['travellers']} guests")
    weights = p.get("aspect_weights") or {}
    for a in sorted(weights, key=lambda k: -float(weights[k]))[:2]:
        if float(weights[a]) >= 3 and (h.get("aspect_scores") or {}).get(a, 0) >= 4.0:
            reasons.append(f"High {a.lower()} score ({h['aspect_scores'][a]:.1f}/5)")
    if (h.get("green_score") or 0) >= 70:
        reasons.append(f"Strong green score ({round(h['green_score'])}/100)")
    if collab_score is not None and collab_score >= 0.75:
        reasons.append("Travellers with similar tastes rated it highly")
    if not reasons and (h.get("avg_rating") or 0) >= 4:
        reasons.append(f"Highly rated by guests ({h['avg_rating']}/5)")
    return reasons


def recommend_hotels(user_id, prefs, hotels, ratings, top_k=10):
    if not hotels:
        return {"recommendations": [], "weights": COLD_WEIGHTS, "cold_start": True, "model_version": MODEL_VERSION}
    content = calculate_content_similarity(hotels, prefs)
    collab, n_rated = calculate_collaborative_score(hotels, ratings, user_id)
    cold = collab is None
    weights = COLD_WEIGHTS if cold else WARM_WEIGHTS
    aspect = calculate_aspect_score(hotels, prefs.get("aspect_weights"))
    final = calculate_hybrid_score(content, collab, aspect, weights)
    wanted = {f.lower() for f in (prefs.get("facilities") or [])}
    order = np.argsort(-final)[:top_k]
    recs = []
    for i in order:
        h = hotels[i]
        c = None if cold else float(collab[i])
        recs.append({
            "hotel_id": h["id"], "score": round(float(final[i]), 4), "content_score": round(float(content[i]), 4),
            "collaborative_score": None if c is None else round(c, 4), "aspect_score": round(float(aspect[i]), 4),
            "reasons": _reasons(h, prefs, c),
            "matched_amenities": [a for a in (h.get("amenities") or []) if a.lower() in wanted],
        })
    return {"recommendations": recs, "weights": weights, "cold_start": cold, "user_ratings": n_rated, "model_version": MODEL_VERSION}
