"""Transparent, rule-based Green Score (0-100): five components worth 20 points each.

The score is deliberately explainable (no black-box model): every point can be traced to a
facility flag, a distance, a count or a review mention.
"""
ENERGY = {"solar_power": 6, "led_lighting": 4, "smart_hvac": 4, "energy_star_appliances": 3, "ev_charging": 3}
WATER = {"low_flow_fixtures": 6, "rainwater_harvesting": 5, "greywater_recycling": 5, "towel_reuse_program": 4}
PRACTICES = {"plastic_free": 4, "recycling_program": 3, "bicycle_rental": 3}

LABELS = {"solar_power": "solar power", "led_lighting": "LED lighting", "smart_hvac": "smart HVAC",
          "energy_star_appliances": "energy-efficient appliances", "ev_charging": "EV charging",
          "low_flow_fixtures": "low-flow fixtures", "rainwater_harvesting": "rainwater harvesting",
          "greywater_recycling": "greywater recycling", "towel_reuse_program": "towel reuse programme",
          "plastic_free": "plastic-free amenities", "recycling_program": "recycling programme", "bicycle_rental": "bicycle rental"}

METHOD = {
    "energy_efficiency": f"facility points {ENERGY}",
    "water_saving": f"facility points {WATER}",
    "public_transport": "20 if a station/stop is within 300 m, falling linearly to 0 at 2 km",
    "walkability": "up to 15 for POIs within 1 km (25+ = full) and up to 5 for a park within 500 m (0 beyond 1.5 km)",
    "sustainability_reviews": f"up to 10 for practices {PRACTICES}; up to 10 from reviews mentioning sustainability "
                              "(share of positive mentions x min(1, mentions/3))",
}


def _flags(info, table):
    got = [k for k in table if info.get(k)]
    return sum(table[k] for k in got), [LABELS[k] for k in got]


def _distance_points(km, full_at, zero_at, points):
    if km is None:
        return 0.0
    if km <= full_at:
        return float(points)
    if km >= zero_at:
        return 0.0
    return points * (zero_at - km) / (zero_at - full_at)


def score_hotel(h):
    info = h.get("green_information") or {}
    energy, energy_items = _flags(info, ENERGY)
    water, water_items = _flags(info, WATER)
    practices, practice_items = _flags(info, PRACTICES)

    transit_km = h.get("transit_distance_km")
    transport = _distance_points(transit_km, 0.3, 2.0, 20)
    pois = int(h.get("pois_within_1km") or 0)
    park_km = h.get("park_distance_km")
    walk = 15 * min(1.0, pois / 25) + _distance_points(park_km, 0.5, 1.5, 5)

    mentions = int(h.get("eco_mentions") or 0)
    positive = int(h.get("eco_positive_mentions") or 0)
    review_pts = 10 * (positive / mentions) * min(1.0, mentions / 3) if mentions else 0.0
    sustain = practices + review_pts

    components = {
        "energy_efficiency": {"label": "Energy efficiency", "points": round(energy, 1), "max": 20, "evidence": energy_items},
        "water_saving": {"label": "Water saving", "points": round(water, 1), "max": 20, "evidence": water_items},
        "public_transport": {"label": "Public transport", "points": round(transport, 1), "max": 20,
                             "evidence": [f"nearest station/stop {transit_km:.2f} km" if transit_km is not None else "no transit data"]},
        "walkability": {"label": "Walkability & parks", "points": round(walk, 1), "max": 20,
                        "evidence": [f"{pois} places within 1 km", f"nearest park {park_km:.2f} km" if park_km is not None else "no park data"]},
        "sustainability_reviews": {"label": "Sustainability practices & reviews", "points": round(sustain, 1), "max": 20,
                                   "evidence": practice_items + [f"{positive}/{mentions} positive sustainability mentions in reviews"]},
    }
    total = round(sum(c["points"] for c in components.values()), 1)
    return {"id": h["id"], "score": total, "components": components}


def score_hotels(hotels):
    return [score_hotel(h) for h in hotels]
