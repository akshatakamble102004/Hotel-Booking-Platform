"""Cancellation prediction (D1): Logistic Regression vs Random Forest vs XGBoost.

    python -m training.train_cancellation

Time-based split (train: arrivals < 2017-01-01, test: later). Leakage columns
(reservation_status, reservation_status_date, assigned_room_type) are excluded.
The model with the best test ROC-AUC is saved for online inference.
"""
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score, roc_auc_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from xgboost import XGBClassifier

from preprocessing.preprocess_booking import CATEGORICAL, NUMERIC, load_clean, time_split
from settings import RANDOM_SEED
from training.common import model_version, rounded, save_bundle, save_metrics

FEATURES = CATEGORICAL + NUMERIC
PAPER_REFERENCE = {"random_forest_roc_auc": 0.799, "xgboost_f1": 0.470}


def preprocessor(scale):
    num = StandardScaler() if scale else "passthrough"
    return ColumnTransformer([
        ("cat", OneHotEncoder(handle_unknown="ignore", min_frequency=20), CATEGORICAL),
        ("num", num, NUMERIC),
    ])


def candidates(pos_weight):
    return {
        "logistic_regression": Pipeline([("prep", preprocessor(True)), ("clf", LogisticRegression(max_iter=2000, C=0.5, random_state=RANDOM_SEED))]),
        "random_forest": Pipeline([("prep", preprocessor(False)), ("clf", RandomForestClassifier(
            n_estimators=300, max_depth=16, min_samples_leaf=5, n_jobs=-1, random_state=RANDOM_SEED))]),
        "xgboost": Pipeline([("prep", preprocessor(False)), ("clf", XGBClassifier(
            n_estimators=400, max_depth=6, learning_rate=0.05, subsample=0.9, colsample_bytree=0.8,
            scale_pos_weight=pos_weight, eval_metric="logloss", n_jobs=-1, random_state=RANDOM_SEED))]),
    }


def evaluate(y, proba, threshold=0.5):
    pred = (proba >= threshold).astype(int)
    return rounded({
        "accuracy": accuracy_score(y, pred), "precision": precision_score(y, pred, zero_division=0),
        "recall": recall_score(y, pred), "f1": f1_score(y, pred), "roc_auc": roc_auc_score(y, proba),
    })


def main():
    df = load_clean()
    train, test = time_split(df)
    X_train, y_train, X_test, y_test = train[FEATURES], train["is_canceled"], test[FEATURES], test["is_canceled"]
    pos_weight = float((y_train == 0).sum() / max(1, (y_train == 1).sum()))
    results, fitted = {}, {}
    for name, pipe in candidates(pos_weight).items():
        print(f"Training {name} ...")
        pipe.fit(X_train, y_train)
        results[name] = evaluate(y_test, pipe.predict_proba(X_test)[:, 1])
        fitted[name] = pipe
        print(f"  {results[name]}")
    best = max(results, key=lambda n: results[n]["roc_auc"])
    version = model_version("cancellation")
    save_bundle("cancellation", {"pipeline": fitted[best], "model_name": best, "version": version,
                                 "features": FEATURES, "threshold": 0.5})
    return save_metrics("cancellation", {
        "task": "Booking cancellation (binary classification)",
        "data_source": "D1 hotel-booking-demand",
        "split": "time-based: train arrivals < 2017-01-01, test >= 2017-01-01",
        "train_rows": int(len(train)), "test_rows": int(len(test)),
        "test_cancellation_rate": round(float(y_test.mean()), 4),
        "models": results, "selected_model": best, "selection_metric": "roc_auc",
        "model_version": version, "paper_reference": PAPER_REFERENCE,
    })


if __name__ == "__main__":
    main()
