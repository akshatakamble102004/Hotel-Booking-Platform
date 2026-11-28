"""Weekly arrival demand forecasting (D1): mean vs seasonal naive vs harmonic regression vs Gradient Boosting.

    python -m training.train_demand

Series: weekly count of non-cancelled arrivals per hotel (City / Resort). The last 16 weeks of
each series are the test set (one-step-ahead evaluation). Gradient Boosting works on series
normalised by their training mean, which makes it transferable to platform hotels of any size.
"""
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error

from preprocessing.preprocess_booking import load_clean
from settings import RANDOM_SEED
from training.common import model_version, rounded, save_bundle, save_metrics

TEST_WEEKS = 16
PAPER_REFERENCE = {"city_hotel_gradient_boosting_mape_pct": 6.4}


def weekly_series(df):
    arrivals = df[df["is_canceled"] == 0].copy()
    arrivals["week_start"] = arrivals["arrival_date"] - pd.to_timedelta(arrivals["arrival_date"].dt.weekday, unit="D")
    s = arrivals.groupby(["hotel", "week_start"]).size().rename("arrivals").reset_index()
    out = {}
    for hotel, g in s.groupby("hotel"):
        series = g.set_index("week_start")["arrivals"].asfreq("W-MON", fill_value=0)
        out[hotel] = series.iloc[1:-1]  # drop partial first/last weeks
    return out


def harmonic_features(dates, t0, k=3):
    woy = dates.isocalendar().week.astype(float).values if hasattr(dates, "isocalendar") else np.asarray(dates)
    cols = {"trend": (np.arange(len(woy)) + t0) / 52.0}
    for i in range(1, k + 1):
        cols[f"sin{i}"] = np.sin(2 * np.pi * i * woy / 52.18)
        cols[f"cos{i}"] = np.cos(2 * np.pi * i * woy / 52.18)
    return pd.DataFrame(cols)


def gb_features(norm_values, week_of_year):
    """Features for predicting step t from the normalised history up to t-1."""
    v = np.asarray(norm_values, dtype=float)
    return [v[-1], v[-2], v[-3], v[-4:].mean(), v[-8:].mean(), np.sin(2 * np.pi * week_of_year / 52.18), np.cos(2 * np.pi * week_of_year / 52.18)]


def gb_dataset(series, start, end):
    norm = series.values / series.iloc[:len(series) - TEST_WEEKS].mean()
    woy = series.index.isocalendar().week.values
    X, y = [], []
    for t in range(max(8, start), end):
        X.append(gb_features(norm[:t], woy[t]))
        y.append(norm[t])
    return np.array(X), np.array(y)


def mape(y, p):
    y, p = np.asarray(y, float), np.asarray(p, float)
    mask = y > 0
    return float(np.mean(np.abs((y[mask] - p[mask]) / y[mask])) * 100)


def main():
    series = weekly_series(load_clean())
    # Gradient Boosting is trained on both hotels' (normalised) training weeks together.
    Xs, ys = zip(*[gb_dataset(s, 8, len(s) - TEST_WEEKS) for s in series.values()])
    gb = GradientBoostingRegressor(n_estimators=300, max_depth=3, learning_rate=0.05, subsample=0.9, random_state=RANDOM_SEED)
    gb.fit(np.vstack(Xs), np.concatenate(ys))

    results, test_series = {}, {}
    for hotel, s in series.items():
        n = len(s)
        train, test = s.iloc[:n - TEST_WEEKS], s.iloc[n - TEST_WEEKS:]
        preds = {"mean": np.full(TEST_WEEKS, train.mean()),
                 "seasonal_naive": s.shift(52).iloc[n - TEST_WEEKS:].fillna(train.mean()).values}
        hr = LinearRegression().fit(harmonic_features(train.index, 0), train.values)
        preds["harmonic_regression"] = hr.predict(harmonic_features(test.index, n - TEST_WEEKS))
        X_test, _ = gb_dataset(s, n - TEST_WEEKS, n)
        preds["gradient_boosting"] = gb.predict(X_test) * train.mean()
        results[hotel] = {m: rounded({"mae": mean_absolute_error(test.values, p), "mape_pct": mape(test.values, p)}, 3) for m, p in preds.items()}
        test_series[hotel] = [{"week_start": str(d.date()), "actual": int(a), "predicted": round(float(p), 1)}
                              for d, a, p in zip(test.index, test.values, preds["gradient_boosting"])]
        print(hotel, results[hotel])

    version = model_version("demand")
    save_bundle("demand", {"model": gb, "model_name": "gradient_boosting", "version": version})
    return save_metrics("demand", {
        "task": "Weekly arrivals forecasting", "data_source": "D1 hotel-booking-demand (non-cancelled arrivals)",
        "split": f"last {TEST_WEEKS} weeks of each hotel series held out; one-step-ahead",
        "weeks_per_series": {h: int(len(s)) for h, s in series.items()},
        "models": results, "selected_model": "gradient_boosting", "test_predictions": test_series,
        "model_version": version, "paper_reference": PAPER_REFERENCE,
    })


if __name__ == "__main__":
    main()
