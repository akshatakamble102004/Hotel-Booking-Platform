"""Dynamic pricing with tabular Q-learning, trained offline in a booking simulator.

    python -m training.train_pricing

State  = (days-before-arrival bucket, rooms-remaining bucket, demand bucket)
Action = price multiplier in {0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.4}
Reward = revenue (multiplier x rooms sold) in the step

Simulator calibration from D1 (Hotel Booking Demand):
  * when booking requests arrive: empirical lead-time distribution of non-cancelled bookings
  * demand levels: mean weekly arrivals in the low / medium / high terciles relative to the overall mean
Assumption (D1 has no price-response data): a request converts with probability
  base_conversion * exp(-elasticity * (multiplier - 1)), with lower elasticity when demand is high.
"""
import numpy as np

from preprocessing.preprocess_booking import load_clean
from settings import PRICE_ACTIONS, RANDOM_SEED
from training.common import model_version, save_bundle, save_metrics
from training.train_demand import weekly_series

DAY_EDGES = [1, 3, 7, 14, 30]            # buckets: 0-1, 2-3, 4-7, 8-14, 15-30, 31+
REMAINING_EDGES = [0.10, 0.25, 0.50, 0.75]  # share of rooms still unsold
DEMAND_LEVELS = ["Low", "Medium", "High"]
# Revenue per request m*exp(-e(m-1)) peaks at m = 1/e: discount when demand is low (e > 1),
# base price at medium (e = 1), premium when demand is high (e < 1); capacity scarcity pushes prices up further.
ELASTICITY = {"Low": 1.4, "Medium": 1.0, "High": 0.6}
BASE_CONVERSION = 0.8
HORIZON = 60
CAPACITY = 20
PAPER_REFERENCE = {"revenue_uplift_vs_fixed_pct": 2.6}


def day_bucket(d):
    return int(np.searchsorted(DAY_EDGES, d, side="left"))


def remaining_bucket(share):
    return int(np.searchsorted(REMAINING_EDGES, share, side="left"))


def calibrate():
    df = load_clean()
    kept = df[df["is_canceled"] == 0]
    lead = np.clip(kept["lead_time"].values, 0, HORIZON)
    pmf = np.bincount(lead, minlength=HORIZON + 1).astype(float)
    pmf /= pmf.sum()
    # Share of a night's eventual bookings already made when `d` days remain (used for the demand "pace").
    full_lead = kept["lead_time"].values
    frac_booked = [float((full_lead > d).mean()) for d in range(0, 366)]
    weekly = np.concatenate([s.values for s in weekly_series(df).values()])
    rel = weekly / weekly.mean()
    q1, q2 = np.quantile(rel, [1 / 3, 2 / 3])
    demand_mult = {"Low": float(rel[rel <= q1].mean()), "Medium": float(rel[(rel > q1) & (rel <= q2)].mean()), "High": float(rel[rel > q2].mean())}
    return pmf, demand_mult, frac_booked


class Simulator:
    def __init__(self, pmf, demand_mult, rng):
        self.pmf, self.demand_mult, self.rng = pmf, demand_mult, rng

    def reset(self, demand=None):
        self.demand = demand or DEMAND_LEVELS[self.rng.integers(3)]
        self.remaining = CAPACITY
        self.day = HORIZON
        # Expected requests over the horizon exceed capacity when demand is high.
        self.total_requests = CAPACITY * 1.25 * self.demand_mult[self.demand]
        return self.state()

    def state(self):
        return day_bucket(self.day), remaining_bucket(self.remaining / CAPACITY), DEMAND_LEVELS.index(self.demand)

    def step(self, multiplier):
        requests = self.rng.poisson(self.total_requests * self.pmf[self.day])
        p = BASE_CONVERSION * np.exp(-ELASTICITY[self.demand] * (multiplier - 1.0))
        sold = min(self.remaining, self.rng.binomial(requests, min(1.0, p)))
        self.remaining -= sold
        self.day -= 1
        done = self.day < 0 or self.remaining == 0
        return (None if done else self.state()), sold * multiplier, done


def train_q(sim, episodes=40000, alpha0=0.15, eps_end=0.05):
    q = np.zeros((len(DAY_EDGES) + 1, len(REMAINING_EDGES) + 1, 3, len(PRICE_ACTIONS)))
    visits = np.zeros(q.shape[:3], dtype=int)
    for ep in range(episodes):
        eps = max(eps_end, 1.0 - ep / (episodes * 0.7))
        alpha = alpha0 * (1 - ep / episodes) + 0.01
        s, done = sim.reset(), False
        while not done:
            a = sim.rng.integers(len(PRICE_ACTIONS)) if sim.rng.random() < eps else int(np.argmax(q[s]))
            s2, r, done = sim.step(PRICE_ACTIONS[a])
            target = r + (0.0 if done else np.max(q[s2]))
            q[s + (a,)] += alpha * (target - q[s + (a,)])
            visits[s] += 1
            s = s2
    return q, visits


def evaluate(pmf, demand_mult, q, episodes=3000):
    """Common random numbers: the learned policy and fixed 1.0x pricing face identical demand draws."""
    revenue = {"q_learning": 0.0, "fixed_1.0x": 0.0}
    per_demand = {d: {"q_learning": 0.0, "fixed_1.0x": 0.0} for d in DEMAND_LEVELS}
    for ep in range(episodes):
        demand = DEMAND_LEVELS[ep % 3]
        for policy in revenue:
            sim = Simulator(pmf, demand_mult, np.random.default_rng(RANDOM_SEED + 10_000 + ep))
            s, done, total = sim.reset(demand), False, 0.0
            while not done:
                m = PRICE_ACTIONS[int(np.argmax(q[s]))] if policy == "q_learning" else 1.0
                s, r, done = sim.step(m)
                total += r
            revenue[policy] += total
            per_demand[demand][policy] += total
    uplift = (revenue["q_learning"] / revenue["fixed_1.0x"] - 1) * 100
    by_demand = {d: round((v["q_learning"] / v["fixed_1.0x"] - 1) * 100, 2) for d, v in per_demand.items()}
    return round(uplift, 2), by_demand, {k: round(v / episodes, 3) for k, v in revenue.items()}


def main():
    pmf, demand_mult, frac_booked = calibrate()
    sim = Simulator(pmf, demand_mult, np.random.default_rng(RANDOM_SEED))
    print("Training Q-learning pricing agent ...")
    q, visits = train_q(sim)
    uplift, by_demand, avg_revenue = evaluate(pmf, demand_mult, q)
    print(f"  revenue uplift vs fixed 1.0x: {uplift}% (by demand {by_demand})")
    policy = {f"days_bucket={d}|remaining_bucket={r}|demand={DEMAND_LEVELS[k]}": PRICE_ACTIONS[int(np.argmax(q[d, r, k]))]
              for d in range(q.shape[0]) for r in range(q.shape[1]) for k in range(3) if visits[d, r, k] > 0}
    version = model_version("pricing")
    save_bundle("pricing", {"q_table": q, "visits": visits, "actions": PRICE_ACTIONS, "day_edges": DAY_EDGES,
                            "remaining_edges": REMAINING_EDGES, "demand_levels": DEMAND_LEVELS,
                            "frac_booked": frac_booked, "version": version})
    return save_metrics("pricing", {
        "task": "Dynamic pricing (tabular Q-learning)", "data_source": "Simulator calibrated on D1 lead times and weekly demand",
        "assumptions": {"elasticity": ELASTICITY, "base_conversion": BASE_CONVERSION, "capacity": CAPACITY, "horizon_days": HORIZON},
        "calibration": {"demand_multipliers": {k: round(v, 3) for k, v in demand_mult.items()}},
        "evaluation": {"episodes": 3000, "revenue_uplift_vs_fixed_pct": uplift, "uplift_by_demand_pct": by_demand,
                       "average_episode_revenue": avg_revenue},
        "states_visited": int((visits > 0).sum()), "states_total": int(visits.size),
        "learned_policy": policy, "model_version": version, "paper_reference": PAPER_REFERENCE,
    })


if __name__ == "__main__":
    main()
