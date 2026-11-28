"""D1 Hotel Booking Demand preprocessing.

    python -m preprocessing.preprocess_booking

Cleaning (as in the research papers):
  * remove exact duplicate rows
  * remove bookings with zero guests (adults + children + babies == 0)
  * remove negative and extreme ADR values (adr < 0 or adr > 1000 EUR)
Outputs datasets/processed/bookings_clean.parquet|csv with an `arrival_date` column for time-based splits.
"""
import json

import pandas as pd

from settings import D1_BOOKINGS, PROCESSED_DIR

MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August",
          "September", "October", "November", "December"]

# Columns that are only known after the outcome (or leak it) and must not be cancellation features.
LEAKAGE_COLUMNS = ["reservation_status", "reservation_status_date", "assigned_room_type"]
# High-cardinality IDs / free codes that do not generalise to platform bookings.
EXCLUDED_ID_COLUMNS = ["agent", "company", "country"]

CATEGORICAL = ["hotel", "arrival_date_month", "meal", "market_segment", "distribution_channel",
               "reserved_room_type", "deposit_type", "customer_type"]
NUMERIC = ["lead_time", "arrival_date_week_number", "arrival_date_day_of_month", "stays_in_weekend_nights",
           "stays_in_week_nights", "adults", "children", "babies", "is_repeated_guest", "previous_cancellations",
           "previous_bookings_not_canceled", "booking_changes", "days_in_waiting_list", "adr",
           "required_car_parking_spaces", "total_of_special_requests"]

CLEAN_PATH = PROCESSED_DIR / "bookings_clean.csv"
REPORT_PATH = PROCESSED_DIR / "bookings_cleaning_report.json"


def load_raw():
    if not D1_BOOKINGS.exists():
        raise FileNotFoundError(f"{D1_BOOKINGS} missing. Run: python -m datasets.download_datasets")
    return pd.read_csv(D1_BOOKINGS)


def clean(df):
    report = {"raw_rows": int(len(df))}
    df = df.drop_duplicates()
    report["after_duplicates"] = int(len(df))
    df = df[(df["adults"].fillna(0) + df["children"].fillna(0) + df["babies"].fillna(0)) > 0]
    report["after_zero_guests"] = int(len(df))
    df = df[(df["adr"] >= 0) & (df["adr"] <= 1000)]
    report["after_adr_filter"] = int(len(df))
    df = df.copy()
    df["children"] = df["children"].fillna(0).astype(int)
    df["meal"] = df["meal"].replace("Undefined", "SC")
    month_num = df["arrival_date_month"].map({m: i + 1 for i, m in enumerate(MONTHS)})
    df["arrival_date"] = pd.to_datetime(dict(year=df["arrival_date_year"], month=month_num, day=df["arrival_date_day_of_month"]))
    report["date_range"] = [str(df["arrival_date"].min().date()), str(df["arrival_date"].max().date())]
    report["cancellation_rate"] = round(float(df["is_canceled"].mean()), 4)
    return df.reset_index(drop=True), report


def time_split(df, cutoff="2017-01-01"):
    """Time-based split: train on arrivals before the cutoff, test on later arrivals (no future leakage)."""
    cutoff = pd.Timestamp(cutoff)
    return df[df["arrival_date"] < cutoff], df[df["arrival_date"] >= cutoff]


def load_clean():
    if not CLEAN_PATH.exists():
        main()
    return pd.read_csv(CLEAN_PATH, parse_dates=["arrival_date"])


def main():
    df, report = clean(load_raw())
    df.to_csv(CLEAN_PATH, index=False)
    REPORT_PATH.write_text(json.dumps(report, indent=2))
    print(f"Cleaned bookings: {report}")
    return df


if __name__ == "__main__":
    main()
