"""D3 Inside Airbnb Bangkok preprocessing -> quarterly neighbourhood activity panel.

    python -m preprocessing.preprocess_listings

D3 is a PROXY: it contains private short-stay listings, not conventional hotels.
Review dates are used as a proxy for stays (demand). Per neighbourhood and quarter:
  reviews            number of reviews written (demand proxy, the growth target)
  active_listings    listings that received at least one review in the quarter
  average_price      mean nightly listing price (THB, current snapshot)
  entire_home_share  share of 'Entire home/apt' among active listings
  average_rating     mean review_scores_rating of active listings
Falls back to a SYNTHETIC panel when the files are missing.
"""
import json

import numpy as np
import pandas as pd

from preprocessing.synthetic import generate_neighbourhood_panel
from settings import D3_LISTINGS, D3_REVIEWS, PROCESSED_DIR

PANEL_PATH = PROCESSED_DIR / "neighbourhood_panel.csv"
REPORT_PATH = PROCESSED_DIR / "neighbourhood_panel_report.json"


def build_panel():
    listings = pd.read_csv(D3_LISTINGS, usecols=["id", "neighbourhood_cleansed", "price", "room_type", "review_scores_rating"])
    listings["price"] = pd.to_numeric(listings["price"].astype(str).str.replace(r"[$,]", "", regex=True), errors="coerce")
    listings = listings[(listings["price"].isna()) | ((listings["price"] > 0) & (listings["price"] < 100000))]
    reviews = pd.read_csv(D3_REVIEWS, usecols=["listing_id", "date"], parse_dates=["date"])
    reviews = reviews[reviews["date"] >= "2016-01-01"]
    reviews["period"] = reviews["date"].dt.to_period("Q")
    last_full = (pd.Timestamp(reviews["date"].max()).to_period("Q") - 1)
    reviews = reviews[reviews["period"] <= last_full]
    merged = reviews.merge(listings, left_on="listing_id", right_on="id", how="inner")
    merged["entire"] = (merged["room_type"] == "Entire home/apt").astype(float)

    per_listing = merged.groupby(["neighbourhood_cleansed", "period", "listing_id"]).agg(
        n=("date", "size"), price=("price", "first"), entire=("entire", "first"), rating=("review_scores_rating", "first"),
    ).reset_index()
    panel = per_listing.groupby(["neighbourhood_cleansed", "period"]).agg(
        reviews=("n", "sum"), active_listings=("listing_id", "nunique"), average_price=("price", "mean"),
        entire_home_share=("entire", "mean"), average_rating=("rating", "mean"),
    ).reset_index().rename(columns={"neighbourhood_cleansed": "neighbourhood"})
    # Complete the grid so quarters with no activity count as zero.
    full = pd.MultiIndex.from_product([panel["neighbourhood"].unique(), sorted(panel["period"].unique())], names=["neighbourhood", "period"])
    panel = panel.set_index(["neighbourhood", "period"]).reindex(full).reset_index()
    panel[["reviews", "active_listings"]] = panel[["reviews", "active_listings"]].fillna(0)
    for c in ["average_price", "entire_home_share", "average_rating"]:
        panel[c] = panel.groupby("neighbourhood")[c].transform(lambda s: s.ffill().bfill())
        panel[c] = panel[c].fillna(panel[c].median())
    panel["period"] = panel["period"].astype(str)
    return panel, {"listings": int(len(listings)), "reviews_used": int(len(merged)), "last_full_quarter": str(last_full)}


def load_panel():
    if not PANEL_PATH.exists():
        main()
    return pd.read_csv(PANEL_PATH), json.loads(REPORT_PATH.read_text())["data_source"]


def main():
    if D3_LISTINGS.exists() and D3_REVIEWS.exists():
        panel, report = build_panel()
        report["data_source"] = "inside-airbnb-bangkok"
    else:
        panel, report = generate_neighbourhood_panel(), {"data_source": "synthetic-demo"}
    report["neighbourhoods"] = int(panel["neighbourhood"].nunique())
    report["periods"] = [str(panel["period"].min()), str(panel["period"].max())]
    panel.to_csv(PANEL_PATH, index=False)
    REPORT_PATH.write_text(json.dumps(report, indent=2, default=lambda o: float(o) if isinstance(o, np.floating) else str(o)))
    print(f"Neighbourhood panel: {report}")
    return panel


if __name__ == "__main__":
    main()
