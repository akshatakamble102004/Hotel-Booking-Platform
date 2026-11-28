"""Review sentiment (D2): Naive Bayes vs Linear SVM vs Logistic Regression on TF-IDF features.

    python -m training.train_reviews

* Split by hotel (GroupShuffleSplit) to avoid leakage of hotel-specific vocabulary.
* Best model by macro-F1 is saved.
* Inconsistency detection is evaluated by flipping the stated rating of 10% of test reviews to the
  opposite polarity (e.g. 5 -> 1) and measuring how well the inconsistency score detects them (ROC-AUC).
"""
import numpy as np
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, f1_score, roc_auc_score
from sklearn.model_selection import GroupShuffleSplit
from sklearn.naive_bayes import ComplementNB
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import label_binarize
from sklearn.svm import LinearSVC

from inference.review_analysis import inconsistency_score
from preprocessing.preprocess_reviews import load_clean
from settings import RANDOM_SEED, SENTIMENTS
from training.common import model_version, rounded, save_bundle, save_metrics

PAPER_REFERENCE = {"macro_f1": 0.631, "inconsistency_auc": 0.962}


def tfidf():
    return TfidfVectorizer(ngram_range=(1, 2), min_df=2, max_df=0.9, sublinear_tf=True, strip_accents="unicode")


def candidates():
    return {
        "naive_bayes": Pipeline([("tfidf", tfidf()), ("clf", ComplementNB(alpha=0.5))]),
        "linear_svm": Pipeline([("tfidf", tfidf()), ("clf", CalibratedClassifierCV(LinearSVC(C=0.5, class_weight="balanced"), cv=3))]),
        "logistic_regression": Pipeline([("tfidf", tfidf()), ("clf", LogisticRegression(max_iter=3000, C=4, class_weight="balanced"))]),
    }


def inconsistency_auc(pipe, test, seed=RANDOM_SEED):
    rng = np.random.default_rng(seed)
    polar = test[test["rating"] != 3].reset_index(drop=True)
    flip = rng.random(len(polar)) < 0.10
    stated = np.where(flip, np.where(polar["rating"] >= 4, 1, 5), polar["rating"])
    proba = pipe.predict_proba(polar["text"])
    classes = list(pipe.classes_)
    scores = np.array([inconsistency_score(p, classes, int(r)) for p, r in zip(proba, stated)])
    # Flag threshold = the score cut-off with the best F1 for detecting the flipped reviews.
    best_t, best_f1 = 0.5, -1.0
    for t in np.arange(0.2, 0.9, 0.025):
        f = f1_score(flip, scores >= t, zero_division=0)
        if f > best_f1:
            best_t, best_f1 = float(t), float(f)
    return float(roc_auc_score(flip.astype(int), scores)), int(flip.sum()), round(best_t, 3), round(best_f1, 4)


def main():
    df, source = load_clean()
    split = GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=RANDOM_SEED)
    train_idx, test_idx = next(split.split(df, groups=df["hotel_id"]))
    train, test = df.iloc[train_idx], df.iloc[test_idx]
    results, fitted = {}, {}
    for name, pipe in candidates().items():
        print(f"Training {name} ...")
        pipe.fit(train["text"], train["sentiment"])
        pred = pipe.predict(test["text"])
        proba = pipe.predict_proba(test["text"])
        y_bin = label_binarize(test["sentiment"], classes=list(pipe.classes_))
        results[name] = rounded({
            "macro_f1": f1_score(test["sentiment"], pred, average="macro"),
            "accuracy": accuracy_score(test["sentiment"], pred),
            "macro_auc_ovr": roc_auc_score(y_bin, proba, average="macro"),
        })
        auc, flipped, threshold, flag_f1 = inconsistency_auc(pipe, test)
        results[name].update(inconsistency_auc=round(auc, 4), flag_threshold=threshold, flag_f1=flag_f1)
        fitted[name] = pipe
        print(f"  {results[name]}")
    # The same probabilities drive sentiment labels, aspect scores and inconsistency flags, so the model
    # is selected on the mean of macro-F1 (labels) and inconsistency ROC-AUC (probability quality).
    for r in results.values():
        r["selection_score"] = round((r["macro_f1"] + r["inconsistency_auc"]) / 2, 4)
    best = max(results, key=lambda n: results[n]["selection_score"])
    auc, flipped, threshold = results[best]["inconsistency_auc"], None, results[best]["flag_threshold"]
    _, flipped, _, _ = inconsistency_auc(fitted[best], test)
    report = classification_report(test["sentiment"], fitted[best].predict(test["text"]), labels=SENTIMENTS, output_dict=True, zero_division=0)
    version = model_version("reviews")
    save_bundle("reviews", {"pipeline": fitted[best], "model_name": best, "version": version, "data_source": source,
                           "flag_threshold": threshold})
    return save_metrics("reviews", {
        "task": "Review sentiment (Negative / Neutral / Positive) + rating-text inconsistency",
        "data_source": source,
        "data_source_note": None if source == "datafiniti" else
        "SYNTHETIC demo corpus (Datafiniti file not present). Metrics are NOT comparable to the paper.",
        "split": "GroupShuffleSplit by hotel, 80/20",
        "train_rows": int(len(train)), "test_rows": int(len(test)),
        "models": results, "selected_model": best, "selection_metric": "mean(macro_f1, inconsistency_auc)",
        "per_class": {k: rounded(v) for k, v in report.items() if k in SENTIMENTS},
        "inconsistency_detection": {"roc_auc": round(auc, 4), "flipped_test_reviews": flipped, "flag_threshold": threshold,
                                    "method": "10% of polar test reviews get the opposite star rating"},
        "model_version": version, "paper_reference": PAPER_REFERENCE,
    })


if __name__ == "__main__":
    main()
