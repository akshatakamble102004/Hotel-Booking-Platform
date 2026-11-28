"""Runs the whole offline pipeline: preprocessing then every training script.

    python -m training.train_all
"""
import time

from preprocessing import preprocess_booking, preprocess_listings, preprocess_reviews
from training import train_adr, train_cancellation, train_demand, train_growth, train_pricing, train_reviews


def main():
    start = time.time()
    preprocess_booking.main()
    preprocess_reviews.main()
    preprocess_listings.main()
    for step in (train_cancellation, train_adr, train_demand, train_reviews, train_pricing, train_growth):
        print(f"\n=== {step.__name__} ===")
        step.main()
    print(f"\nAll models trained in {time.time() - start:.0f}s. Metrics: ml-service/evaluation/*.json")


if __name__ == "__main__":
    main()
