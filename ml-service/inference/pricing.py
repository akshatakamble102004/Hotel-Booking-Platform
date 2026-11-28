"""Online dynamic pricing: looks up the greedy action of the offline-trained Q-table."""
import numpy as np

from inference import registry

# States seen fewer times than this during training fall back to the base price (1.0x).
MIN_STATE_VISITS = 100


def demand_bucket(bundle, days_before, occupancy, is_weekend, is_holiday):
    """Demand from booking pace: occupancy now vs the occupancy typically reached this far out
    (from the D1 lead-time distribution), boosted for weekends and public holidays."""
    frac = bundle["frac_booked"][min(max(days_before, 0), len(bundle["frac_booked"]) - 1)]
    expected = 0.75 * frac  # occupancy a typical night has already reached with `days_before` days left
    pace = (occupancy + 0.02) / (expected + 0.02)
    if is_weekend:
        pace *= 1.1
    if is_holiday:
        pace *= 1.25
    level = "Low" if pace < 0.8 else "Medium" if pace < 1.2 else "High"
    return level, round(float(pace), 3)


def quote(nights):
    b = registry.get("pricing")
    q, actions = b["q_table"], b["actions"]
    out = []
    for n in nights:
        days = int(n["days_before"])
        share = (n["remaining_units"] / n["total_units"]) if n["total_units"] else 0.0
        level, pace = demand_bucket(b, days, float(n["occupancy_rate"]), n["is_weekend"], n["is_holiday"])
        state = (int(np.searchsorted(b["day_edges"], days, side="left")),
                 int(np.searchsorted(b["remaining_edges"], share, side="left")),
                 b["demand_levels"].index(level))
        visited = b["visits"][state] >= MIN_STATE_VISITS
        multiplier = actions[int(np.argmax(q[state]))] if visited else 1.0
        out.append({"date": n["date"], "multiplier": float(multiplier), "demand_bucket": level, "demand_pace": pace,
                    "state": {"days_bucket": state[0], "remaining_bucket": state[1], "demand": level},
                    "policy_hit": bool(visited)})
    return b, out
