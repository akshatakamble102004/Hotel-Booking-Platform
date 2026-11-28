"""Neighbourhood growth prediction (D3 Inside Airbnb Bangkok proxy) with Gradient Boosting.

    python -m training.train_growth

Target: next-quarter log growth of review activity (demand proxy) per neighbourhood.
Features: current reviews, active listings, average price, entire-home share, rating,
1-quarter and 4-quarter (year-on-year) growth, quarter of year.
Evaluation: the most recent quarter is held out and compared with a no-change baseline.
Predictions for the next quarter are precomputed here (batch) and served by the API.
"""
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.metrics import mean_absolute_error

from preprocessing.preprocess_listings import load_panel
from settings import RANDOM_SEED
from training.common import model_version, rounded, save_bundle, save_metrics

FEATURES = ["log_reviews", "log_listings", "log_price", "entire_home_share", "average_rating", "growth_1q", "growth_4q", "q_sin", "q_cos"]
MIN_ACTIVITY = 30  # reviews per quarter below which a forecast is labelled low-confidence


def featurize(panel):
    p = panel.copy()
    p["period"] = pd.PeriodIndex(p["period"], freq="Q")
    p = p.sort_values(["neighbourhood", "period"])
    g = p.groupby("neighbourhood")
    p["log_reviews"] = np.log1p(p["reviews"])
    p["log_listings"] = np.log1p(p["active_listings"])
    p["log_price"] = np.log1p(p["average_price"])
    p["growth_1q"] = p["log_reviews"] - g["log_reviews"].shift(1)
    p["growth_4q"] = p["log_reviews"] - g["log_reviews"].shift(4)
    p["q_sin"] = np.sin(2 * np.pi * p["period"].dt.quarter / 4)
    p["q_cos"] = np.cos(2 * np.pi * p["period"].dt.quarter / 4)
    p["target"] = g["log_reviews"].shift(-1) - p["log_reviews"]
    return p


def label(growth, current):
    if current < MIN_ACTIVITY:
        return "Low", "Low current activity: forecast is uncertain; monitor before investing"
    if growth >= 0.10:
        return "High", "Strong expansion potential"
    if growth >= 0.0:
        return "Medium", "Stable demand: selective expansion"
    return "Low", "Declining demand: avoid new capacity"


def main():
    panel, source = load_panel()
    p = featurize(panel)
    periods = sorted(p["period"].unique())
    last, test_period = periods[-1], periods[-2]
    usable = p.dropna(subset=FEATURES + ["target"])
    train = usable[usable["period"] < test_period]
    test = usable[usable["period"] == test_period]
    model = GradientBoostingRegressor(n_estimators=400, max_depth=3, learning_rate=0.03, subsample=0.8, random_state=RANDOM_SEED)
    model.fit(train[FEATURES], train["target"])
    pred = model.predict(test[FEATURES])
    to_count = lambda logr, g: np.expm1(logr + g)  # noqa: E731
    actual_next = to_count(test["log_reviews"], test["target"])
    metrics = {
        "gradient_boosting": rounded({"mae_log_growth": mean_absolute_error(test["target"], pred),
                                      "mae_reviews": mean_absolute_error(actual_next, to_count(test["log_reviews"], pred)),
                                      "direction_accuracy": float(np.mean(np.sign(pred) == np.sign(test["target"])))}),
        "no_change_baseline": rounded({"mae_log_growth": mean_absolute_error(test["target"], np.zeros(len(test))),
                                       "mae_reviews": mean_absolute_error(actual_next, test["reviews"])}),
    }
    print(metrics)

    # Refit on all labelled quarters, then forecast the quarter after the latest one (batch output).
    model.fit(usable[FEATURES], usable["target"])
    latest = p[p["period"] == last].dropna(subset=FEATURES)
    g = model.predict(latest[FEATURES])
    rows = []
    for (_, r), growth in zip(latest.iterrows(), g):
        predicted = float(np.expm1(r["log_reviews"] + growth))
        pct = float(np.expm1(growth))
        lbl, rec = label(pct, r["reviews"])
        rows.append({"neighbourhood": r["neighbourhood"], "active_listings": int(r["active_listings"]),
                     "average_price": round(float(r["average_price"]), 2), "current_reviews": round(float(r["reviews"]), 1),
                     "predicted_reviews": round(predicted, 1), "predicted_growth": round(pct, 4),
                     "growth_label": lbl, "recommendation": rec})
    rows.sort(key=lambda x: (x["current_reviews"] < MIN_ACTIVITY, -x["predicted_growth"]))
    for i, r in enumerate(rows):
        r["rank"] = i + 1
    version = model_version("growth")
    forecast_period = str(last + 1)
    save_bundle("growth", {"model": model, "features": FEATURES, "version": version, "data_source": source,
                           "forecast": {"period": forecast_period, "rows": rows}})
    return save_metrics("growth", {
        "task": "Neighbourhood growth (next-quarter review activity)", "data_source": source,
        "data_source_note": "Inside Airbnb listings are a PROXY for hotel demand (private accommodation, not hotels).",
        "split": f"train quarters < {test_period}, test = {test_period} -> {last}",
        "train_rows": int(len(train)), "test_rows": int(len(test)), "models": metrics,
        "forecast_period": forecast_period, "average_price_currency": "THB", "model_version": version,
    })


if __name__ == "__main__":
    main()
