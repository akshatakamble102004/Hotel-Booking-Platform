"""ADR (average daily rate) regression (D1): hotel-month mean baseline vs Ridge vs Random Forest vs XGBoost.

    python -m training.train_adr

Trained on non-cancelled bookings with ADR > 0, time-based split. Selected by test MAE.
Also precomputes a month-of-year seasonal index from the selected model (used to transfer
the D1 seasonality to platform ADR forecasts).
"""
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from xgboost import XGBRegressor

from preprocessing.preprocess_booking import MONTHS, load_clean, time_split
from settings import RANDOM_SEED
from training.common import model_version, rounded, save_bundle, save_metrics

CATEGORICAL = ["hotel", "arrival_date_month", "meal", "market_segment", "distribution_channel",
               "reserved_room_type", "customer_type", "deposit_type"]
NUMERIC = ["arrival_date_week_number", "arrival_date_day_of_month", "stays_in_weekend_nights", "stays_in_week_nights",
           "adults", "children", "babies", "lead_time", "is_repeated_guest", "total_of_special_requests",
           "required_car_parking_spaces"]
FEATURES = CATEGORICAL + NUMERIC
PAPER_REFERENCE = {"random_forest_mae_eur": 21.13}

# A "typical" booking used to read out the seasonal ADR profile of the model.
TYPICAL_BOOKING = {"meal": "BB", "market_segment": "Online TA", "distribution_channel": "TA/TO", "reserved_room_type": "A",
                   "customer_type": "Transient", "deposit_type": "No Deposit", "arrival_date_day_of_month": 15,
                   "stays_in_weekend_nights": 1, "stays_in_week_nights": 2, "adults": 2, "children": 0, "babies": 0,
                   "lead_time": 45, "is_repeated_guest": 0, "total_of_special_requests": 1, "required_car_parking_spaces": 0}


class HotelMonthMean:
    """Baseline: predict the training mean ADR of the booking's hotel and arrival month."""

    def fit(self, X, y):
        frame = X[["hotel", "arrival_date_month"]].assign(y=y.values)
        self.table = frame.groupby(["hotel", "arrival_date_month"])["y"].mean().to_dict()
        self.global_mean = float(y.mean())
        return self

    def predict(self, X):
        return np.array([self.table.get((h, m), self.global_mean) for h, m in zip(X["hotel"], X["arrival_date_month"])])


def prep(scale):
    return ColumnTransformer([("cat", OneHotEncoder(handle_unknown="ignore"), CATEGORICAL),
                              ("num", StandardScaler() if scale else "passthrough", NUMERIC)])


def candidates():
    return {
        "hotel_month_mean": HotelMonthMean(),
        "ridge": Pipeline([("prep", prep(True)), ("reg", Ridge(alpha=1.0))]),
        "random_forest": Pipeline([("prep", prep(False)), ("reg", RandomForestRegressor(
            n_estimators=200, max_depth=22, min_samples_leaf=4, n_jobs=-1, random_state=RANDOM_SEED))]),
        "xgboost": Pipeline([("prep", prep(False)), ("reg", XGBRegressor(
            n_estimators=600, max_depth=7, learning_rate=0.05, subsample=0.9, colsample_bytree=0.8,
            n_jobs=-1, random_state=RANDOM_SEED))]),
    }


def seasonal_index(model):
    """ADR predicted for a typical booking in each month, divided by its annual mean, per hotel type."""
    out = {}
    for hotel in ["City Hotel", "Resort Hotel"]:
        rows = []
        for i, m in enumerate(MONTHS):
            rows.append({**TYPICAL_BOOKING, "hotel": hotel, "arrival_date_month": m, "arrival_date_week_number": int(i * 4.35 + 2)})
        preds = model.predict(pd.DataFrame(rows)[FEATURES])
        out[hotel] = [round(float(p / preds.mean()), 4) for p in preds]
    return out


def main():
    df = load_clean()
    df = df[(df["is_canceled"] == 0) & (df["adr"] > 0)]
    train, test = time_split(df)
    X_train, y_train, X_test, y_test = train[FEATURES], train["adr"], test[FEATURES], test["adr"]
    results, fitted = {}, {}
    for name, model in candidates().items():
        print(f"Training {name} ...")
        model.fit(X_train, y_train)
        pred = model.predict(X_test)
        results[name] = rounded({"mae": mean_absolute_error(y_test, pred),
                                 "rmse": float(np.sqrt(mean_squared_error(y_test, pred))), "r2": r2_score(y_test, pred)}, 3)
        fitted[name] = model
        print(f"  {results[name]}")
    best = min((n for n in results if n != "hotel_month_mean"), key=lambda n: results[n]["mae"])
    version = model_version("adr")
    save_bundle("adr", {"pipeline": fitted[best], "model_name": best, "version": version, "features": FEATURES,
                        "typical_booking": TYPICAL_BOOKING, "seasonal_index": seasonal_index(fitted[best])})
    return save_metrics("adr", {
        "task": "ADR regression (EUR)", "data_source": "D1 hotel-booking-demand (non-cancelled, adr > 0)",
        "split": "time-based: train arrivals < 2017-01-01, test >= 2017-01-01",
        "train_rows": int(len(train)), "test_rows": int(len(test)), "currency": "EUR",
        "models": results, "selected_model": best, "selection_metric": "mae",
        "model_version": version, "paper_reference": PAPER_REFERENCE,
    })


if __name__ == "__main__":
    main()
