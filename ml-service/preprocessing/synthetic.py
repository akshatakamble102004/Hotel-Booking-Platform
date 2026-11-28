"""SYNTHETIC DEMO fallback corpus for D2 (used only when the Datafiniti file is not present).

The generated reviews are composed from templated sentences with randomised vocabulary,
mixed-polarity sentences and rating noise so that the task is not trivially separable.
Every metric computed on it is reported with data_source="synthetic-demo" and is NOT
comparable to the research papers.
"""
import numpy as np
import pandas as pd

from settings import RANDOM_SEED

ASPECT_LEXICON = {
    "Room & Comfort": {
        "nouns": ["room", "bed", "mattress", "pillows", "air conditioning", "bathroom", "shower", "balcony", "view"],
        "pos": ["comfortable", "spacious", "cosy", "quiet", "modern", "lovely", "bright"],
        "neg": ["cramped", "noisy", "uncomfortable", "tiny", "outdated", "broken", "stuffy"],
    },
    "Staff & Service": {
        "nouns": ["staff", "reception", "front desk", "concierge", "service", "check-in", "manager", "housekeeper"],
        "pos": ["friendly", "helpful", "welcoming", "professional", "attentive", "polite", "efficient"],
        "neg": ["rude", "unhelpful", "slow", "dismissive", "unprofessional", "careless", "arrogant"],
    },
    "Cleanliness": {
        "nouns": ["room", "bathroom", "sheets", "towels", "carpet", "lobby", "pool", "floor"],
        "pos": ["spotless", "clean", "immaculate", "fresh", "tidy", "hygienic"],
        "neg": ["dirty", "filthy", "stained", "dusty", "smelly", "mouldy", "grimy"],
    },
    "Food & Dining": {
        "nouns": ["breakfast", "restaurant", "buffet", "coffee", "dinner", "menu", "room service", "bar"],
        "pos": ["delicious", "tasty", "fresh", "excellent", "varied", "generous"],
        "neg": ["bland", "cold", "stale", "overpriced", "disappointing", "limited", "greasy"],
    },
    "Location": {
        "nouns": ["location", "area", "neighbourhood", "metro access", "street", "surroundings"],
        "pos": ["convenient", "central", "perfect", "safe", "walkable", "great"],
        "neg": ["remote", "inconvenient", "unsafe", "isolated", "noisy", "far away"],
    },
    "Cost-effectiveness": {
        "nouns": ["price", "value", "rate", "deal", "cost"],
        "pos": ["reasonable", "fair", "affordable", "excellent value", "worth it"],
        "neg": ["overpriced", "too expensive", "a rip-off", "not worth it", "steep"],
    },
}
NEUTRAL_ADJ = ["okay", "average", "acceptable", "fine", "standard", "ordinary", "decent"]
INTENSIFIERS = ["", "", "very ", "really ", "quite ", "extremely ", "a bit ", "rather "]
POS_TEMPLATES = ["The {n} was {i}{a}.", "We found the {n} {i}{a}.", "Really liked how {a} the {n} was.", "{N} was {i}{a} overall."]
NEG_TEMPLATES = ["The {n} was {i}{a}.", "Unfortunately the {n} was {i}{a}.", "We were annoyed that the {n} was {a}.", "{N} was {i}{a}, sadly."]
NEU_TEMPLATES = ["The {n} was {a}.", "{N} was {a}, nothing special.", "The {n} was {a} for the price."]
FILLERS = ["We stayed three nights.", "Came here for a business trip.", "It was our first visit.",
           "Booked through a travel site.", "Travelled with family.", "We arrived late at night.", ""]


def _sentence(rng, aspect, polarity):
    lex = ASPECT_LEXICON[aspect]
    n = rng.choice(lex["nouns"])
    if polarity == "pos":
        a, t = rng.choice(lex["pos"]), rng.choice(POS_TEMPLATES)
    elif polarity == "neg":
        a, t = rng.choice(lex["neg"]), rng.choice(NEG_TEMPLATES)
    else:
        a, t = rng.choice(NEUTRAL_ADJ), rng.choice(NEU_TEMPLATES)
    return t.format(n=n, N=n.capitalize(), a=a, i=rng.choice(INTENSIFIERS))


def generate_reviews(n_hotels=150, reviews_per_hotel=(20, 60), seed=RANDOM_SEED):
    rng = np.random.default_rng(seed)
    aspects = list(ASPECT_LEXICON)
    rows = []
    for h in range(n_hotels):
        quality = rng.beta(3, 2, size=len(aspects))
        for _ in range(rng.integers(*reviews_per_hotel)):
            latent = float(np.clip(quality.mean() + rng.normal(0, 0.22), 0, 1))
            rating = int(np.clip(round(1 + 4 * latent), 1, 5))
            sentences = []
            for idx in rng.choice(len(aspects), size=rng.integers(2, 5), replace=False):
                s = 0.35 * quality[idx] + 0.65 * latent + rng.normal(0, 0.10)
                pol = "pos" if s > 0.62 else "neg" if s < 0.42 else "neu"
                sentences.append(_sentence(rng, aspects[idx], pol))
            filler = rng.choice(FILLERS)
            if filler:
                sentences.insert(int(rng.integers(0, len(sentences) + 1)), filler)
            # Label noise: some guests' stars disagree with their text (real-world reviews behave this way).
            if rng.random() < 0.05:
                rating = int(np.clip(rating + rng.choice([-2, -1, 1, 2]), 1, 5))
            rows.append({"hotel_id": f"synthetic-{h}", "rating": rating, "text": " ".join(sentences)})
    return pd.DataFrame(rows)


BANGKOK_DISTRICTS = [
    "Bang Bon", "Bang Kapi", "Bang Khae", "Bang Khen", "Bang Kho laen", "Bang Khun thain", "Bang Na", "Bang Phlat",
    "Bang Rak", "Bang Sue", "Bangkok Noi", "Bangkok Yai", "Bueng Kum", "Chatu Chak", "Chom Thong", "Din Daeng",
    "Don Mueang", "Dusit", "Huai Khwang", "Khan Na Yao", "Khlong Sam Wa", "Khlong San", "Khlong Toei", "Lak Si",
    "Lat Krabang", "Lat Phrao", "Min Buri", "Nong Chok", "Nong Khaem", "Parthum Wan", "Phasi Charoen", "Phaya Thai",
    "Phra Khanong", "Phra Nakhon", "Pom Prap Sattru Phai", "Prawet", "Rat Burana", "Ratchathewi", "Sai Mai",
    "Samphanthawong", "Saphan Sung", "Sathon", "Suan Luang", "Taling Chan", "Thawi Watthana", "Thon buri",
    "Thung khru", "Vadhana", "Wang Thong Lang", "Yan na wa",
]


def generate_neighbourhood_panel(seed=RANDOM_SEED):
    """SYNTHETIC D3 fallback: quarterly neighbourhood activity panel with the same schema as the real one."""
    rng = np.random.default_rng(seed)
    quarters = pd.period_range("2019Q1", "2025Q4", freq="Q")
    rows = []
    for name in BANGKOK_DISTRICTS:
        size = rng.lognormal(4, 1)
        growth = rng.normal(0.03, 0.04)
        price = rng.lognormal(7.3, 0.4)
        for i, q in enumerate(quarters):
            covid = 0.25 if "2020Q2" <= str(q) <= "2021Q4" else 1.0
            reviews = max(0.0, size * (1 + growth) ** i * covid * rng.lognormal(0, 0.12))
            rows.append({
                "neighbourhood": name, "period": str(q), "reviews": reviews,
                "active_listings": max(1.0, reviews * rng.uniform(0.5, 0.8)),
                "average_price": price * rng.uniform(0.95, 1.05),
                "entire_home_share": float(np.clip(rng.normal(0.6, 0.15), 0, 1)),
                "average_rating": float(np.clip(rng.normal(4.6, 0.15), 1, 5)),
            })
    return pd.DataFrame(rows)
