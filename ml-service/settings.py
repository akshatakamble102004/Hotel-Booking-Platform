"""Shared paths and constants for preprocessing, training and inference."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RAW_DIR = ROOT / "datasets" / "raw"
PROCESSED_DIR = ROOT / "datasets" / "processed"
MODELS_DIR = ROOT / "saved_models"
EVAL_DIR = ROOT / "evaluation"

for d in (RAW_DIR, PROCESSED_DIR, MODELS_DIR, EVAL_DIR):
    d.mkdir(parents=True, exist_ok=True)

RANDOM_SEED = 42

# Raw dataset locations (see data/README.md)
D1_BOOKINGS = RAW_DIR / "hotel_bookings.csv"           # Hotel Booking Demand
D2_REVIEWS = RAW_DIR / "datafiniti_hotel_reviews.csv"  # Datafiniti Hotel Reviews
D3_LISTINGS = RAW_DIR / "bangkok_listings.csv.gz"      # Inside Airbnb Bangkok listings
D3_REVIEWS = RAW_DIR / "bangkok_reviews.csv.gz"        # Inside Airbnb Bangkok reviews (dates)

ASPECTS = ["Room & Comfort", "Staff & Service", "Cleanliness", "Food & Dining", "Location", "Cost-effectiveness"]
SENTIMENTS = ["Negative", "Neutral", "Positive"]
PRICE_ACTIONS = [0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.4]
