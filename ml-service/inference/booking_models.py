"""Online inference for the D1 booking models: cancellation, ADR and weekly demand."""
import numpy as np
import pandas as pd

from inference import registry
from training.train_demand import gb_features

MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
          "September", "October", "November", "December"]

# Defaults for any D1 feature the caller does not supply (most common values in D1).
DEFAULTS = {
    "hotel": "City Hotel", "lead_time": 30, "arrival_date_month": "August", "arrival_date_week_number": 32,
    "arrival_date_day_of_month": 15, "stays_in_weekend_nights": 1, "stays_in_week_nights": 2, "adults": 2,
    "children": 0, "babies": 0, "meal": "BB", "market_segment": "Online TA", "distribution_channel": "TA/TO",
    "is_repeated_guest": 0, "previous_cancellations": 0, "previous_bookings_not_canceled": 0, "reserved_room_type": "A",
    "booking_changes": 0, "deposit_type": "No Deposit", "days_in_waiting_list": 0, "customer_type": "Transient",
    "adr": 100.0, "required_car_parking_spaces": 0, "total_of_special_requests": 0,
}


def _frame(rows, features):
    return pd.DataFrame([{f: r.get(f, DEFAULTS.get(f)) if r.get(f) is not None else DEFAULTS.get(f) for f in features} for r in rows])


def risk_level(p):
    return "HIGH" if p >= 0.6 else "MEDIUM" if p >= 0.35 else "LOW"


def predict_cancellation(bookings):
    b = registry.get("cancellation")
    proba = b["pipeline"].predict_proba(_frame(bookings, b["features"]))[:, 1]
    return b, [{"probability": round(float(p), 4), "risk": risk_level(p), "will_cancel": bool(p >= b["threshold"])} for p in proba]


def predict_adr(items):
    b = registry.get("adr")
    preds = b["pipeline"].predict(_frame(items, b["features"]))
    return b, [{"adr": round(float(max(0.0, p)), 2)} for p in preds]


def adr_seasonal_index(months, hotel="City Hotel"):
    b = registry.get("adr")
    table = b["seasonal_index"].get(hotel) or b["seasonal_index"]["City Hotel"]
    return b, [table[m - 1] for m in months]


def forecast_demand(history, horizon):
    """Recursive multi-step forecast with the Gradient Boosting model trained on normalised D1 series."""
    b = registry.get("demand")
    values = np.array([float(h["arrivals"]) for h in history])
    scale = values.mean() if values.mean() > 0 else 1.0
    norm = list(values / scale)
    last = pd.Timestamp(history[-1]["week_start"])
    out = []
    for step in range(1, horizon + 1):
        week = last + pd.Timedelta(weeks=step)
        x = gb_features(norm, int(week.isocalendar().week))
        nxt = max(0.0, float(b["model"].predict([x])[0]))
        norm.append(nxt)
        out.append({"week_start": str(week.date()), "predicted": round(nxt * scale, 1)})
    return b, out
