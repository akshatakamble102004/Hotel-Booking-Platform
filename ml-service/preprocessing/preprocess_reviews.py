"""D2 Datafiniti Hotel Reviews preprocessing.

    python -m preprocessing.preprocess_reviews

Cleaning (as in the research papers):
  * remove missing text
  * remove invalid / out-of-range ratings (keep 1..5; fractional ratings are rounded)
  * remove very short reviews (< 20 characters)
  * remove duplicate reviews
Label mapping: 1-2 Negative, 3 Neutral, 4-5 Positive.
Falls back to the SYNTHETIC demo corpus when the Datafiniti CSV is not present.
"""
import json

import pandas as pd

from preprocessing.synthetic import generate_reviews
from settings import D2_REVIEWS, PROCESSED_DIR

CLEAN_PATH = PROCESSED_DIR / "reviews_clean.csv"
REPORT_PATH = PROCESSED_DIR / "reviews_cleaning_report.json"
MIN_CHARS = 20


def rating_to_sentiment(r):
    return "Negative" if r <= 2 else "Neutral" if r == 3 else "Positive"


def load_raw():
    if D2_REVIEWS.exists():
        df = pd.read_csv(D2_REVIEWS, low_memory=False)
        hotel_col = next(c for c in ["name", "id", "address"] if c in df.columns)
        title = df["reviews.title"].fillna("") if "reviews.title" in df.columns else ""
        out = pd.DataFrame({
            "hotel_id": df[hotel_col].astype(str),
            "rating": pd.to_numeric(df["reviews.rating"], errors="coerce"),
            "text": (title + ". " + df["reviews.text"].fillna("")).str.strip(". ").where(df["reviews.text"].notna()),
        })
        return out, "datafiniti"
    return generate_reviews(), "synthetic-demo"


def clean(df):
    report = {"raw_rows": int(len(df))}
    df = df.dropna(subset=["text", "rating"])
    report["after_missing"] = int(len(df))
    df = df[(df["rating"] >= 1) & (df["rating"] <= 5)].copy()
    df["rating"] = df["rating"].round().astype(int)
    report["after_rating_filter"] = int(len(df))
    df["text"] = df["text"].astype(str).str.strip()
    df = df[df["text"].str.len() >= MIN_CHARS]
    report["after_short_filter"] = int(len(df))
    df = df.drop_duplicates(subset=["text"])
    report["after_duplicates"] = int(len(df))
    df["sentiment"] = df["rating"].map(rating_to_sentiment)
    report["hotels"] = int(df["hotel_id"].nunique())
    report["class_balance"] = df["sentiment"].value_counts(normalize=True).round(4).to_dict()
    return df.reset_index(drop=True), report


def load_clean():
    if not CLEAN_PATH.exists():
        main()
    df = pd.read_csv(CLEAN_PATH)
    return df, json.loads(REPORT_PATH.read_text())["data_source"]


def main():
    raw, source = load_raw()
    df, report = clean(raw)
    report["data_source"] = source
    df.to_csv(CLEAN_PATH, index=False)
    REPORT_PATH.write_text(json.dumps(report, indent=2))
    print(f"Cleaned reviews ({source}): {report}")
    return df


if __name__ == "__main__":
    main()
