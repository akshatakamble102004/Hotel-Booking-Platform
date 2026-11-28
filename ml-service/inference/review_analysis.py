"""Review intelligence at inference time: sentiment, aspect scores, rating-text inconsistency.

* Sentiment: TF-IDF + the best of NB / Linear SVM / Logistic Regression (chosen offline by macro-F1).
* Aspects: each sentence is assigned to aspects by a keyword lexicon; its sentiment probabilities
  are mapped to a 1-5 score (P(neg)*1 + P(neu)*3 + P(pos)*5). Aspect score = mean over its sentences.
* Inconsistency: probability that the text expresses the polarity *opposite* to the stated rating.
"""
import re

import numpy as np

from settings import ASPECTS

ASPECT_KEYWORDS = {
    "Room & Comfort": ["room", "bed", "mattress", "pillow", "comfort", "comfortable", "spacious", "quiet", "noisy", "noise",
                       "air conditioning", "aircon", "shower", "bathroom", "balcony", "view", "cosy", "cramped", "tiny", "suite"],
    "Staff & Service": ["staff", "service", "reception", "front desk", "concierge", "check-in", "check in", "manager",
                        "friendly", "helpful", "rude", "polite", "welcoming", "employee", "waiter", "housekeeper"],
    "Cleanliness": ["clean", "cleanliness", "dirty", "filthy", "spotless", "stain", "stained", "dust", "dusty", "mould",
                    "mold", "smell", "smelly", "hygien", "immaculate", "housekeeping", "tidy", "grimy"],
    "Food & Dining": ["breakfast", "food", "restaurant", "buffet", "dinner", "lunch", "coffee", "meal", "menu", "delicious",
                      "tasty", "bland", "bar", "drink", "room service", "dining"],
    "Location": ["location", "located", "area", "neighbourhood", "neighborhood", "walk", "walking distance", "nearby", "close to",
                 "far from", "metro", "skytrain", "station", "central", "convenient", "street", "surroundings"],
    "Cost-effectiveness": ["price", "value", "money", "expensive", "cheap", "overpriced", "worth", "cost", "rate", "affordable",
                           "deal", "reasonable", "rip-off"],
}
_PATTERNS = {a: re.compile(r"\b(" + "|".join(re.escape(k) for k in kws) + r")", re.I) for a, kws in ASPECT_KEYWORDS.items()}
_SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+|\n+")
SENTIMENT_SCORE = {"Negative": 1.0, "Neutral": 3.0, "Positive": 5.0}
INCONSISTENCY_THRESHOLD = 0.6


def split_sentences(text):
    return [s.strip() for s in _SENTENCE_SPLIT.split(text or "") if len(s.strip()) > 3]


def aspects_for(sentence):
    return [a for a, p in _PATTERNS.items() if p.search(sentence)]


def inconsistency_score(proba, classes, rating):
    """P(text polarity opposite to the stated rating). Neutral (3-star) ratings are rarely flagged."""
    p = dict(zip(classes, proba))
    if rating is None:
        return None
    if rating >= 4:
        return float(p["Negative"])
    if rating <= 2:
        return float(p["Positive"])
    return float(max(p["Negative"], p["Positive"]) * 0.5)


class ReviewAnalyzer:
    def __init__(self, bundle):
        self.pipeline = bundle["pipeline"]
        self.model_name = bundle["model_name"]
        self.version = bundle["version"]
        self.classes = list(self.pipeline.classes_)
        # The threshold is learned on polar (1-2 / 4-5 star) reviews; a floor of 0.5 means a review is only
        # flagged when the text is more likely than not to express the opposite polarity.
        self.flag_threshold = max(bundle.get("flag_threshold", INCONSISTENCY_THRESHOLD), 0.5)

    def _proba(self, texts):
        return self.pipeline.predict_proba(texts)

    def analyze(self, reviews):
        texts = [r["text"] for r in reviews]
        review_proba = self._proba(texts)
        sentences = [split_sentences(t) for t in texts]
        flat = [s for ss in sentences for s in ss]
        sent_proba = self._proba(flat) if flat else np.zeros((0, len(self.classes)))
        sent_scores = sent_proba @ np.array([SENTIMENT_SCORE[c] for c in self.classes]) if flat else []

        results, offset = [], 0
        for r, proba, ss in zip(reviews, review_proba, sentences):
            agg = {}
            for j, s in enumerate(ss):
                for a in aspects_for(s):
                    agg.setdefault(a, []).append(float(sent_scores[offset + j]))
            offset += len(ss)
            aspects = {a: {"score": round(float(np.mean(v)), 2), "sentences": len(v)} for a, v in agg.items()}
            label = self.classes[int(np.argmax(proba))]
            score = inconsistency_score(proba, self.classes, r.get("rating"))
            # 3-star (neutral) ratings are never flagged: positive or negative text does not contradict them.
            flagged = score is not None and r.get("rating") != 3 and score >= self.flag_threshold
            results.append({
                "id": r["id"],
                "sentiment": label,
                "confidence": round(float(np.max(proba)), 4),
                "probabilities": {c: round(float(p), 4) for c, p in zip(self.classes, proba)},
                "aspects": aspects,
                "inconsistency": None if score is None else {
                    "score": round(score, 4),
                    "flagged": flagged,
                    "reason": (f"Potential rating-text inconsistency: {r['rating']}-star rating but the text reads {label.lower()}."
                               if flagged else None),
                },
            })
        return results


__all__ = ["ReviewAnalyzer", "ASPECTS", "split_sentences", "aspects_for", "inconsistency_score", "INCONSISTENCY_THRESHOLD"]
