"""Downloads the public research datasets where licences allow automated download.

    python -m datasets.download_datasets

D1 Hotel Booking Demand  -> public mirror (TidyTuesday 2020-02-11, same data as the Kaggle set)
D3 Inside Airbnb Bangkok -> latest snapshot linked from insideairbnb.com/get-the-data
D2 Datafiniti reviews    -> requires a Kaggle login, so it must be placed manually (see data/README.md)
"""
import re
import sys

import requests

from settings import D1_BOOKINGS, D2_REVIEWS, D3_LISTINGS, D3_REVIEWS

D1_URL = "https://raw.githubusercontent.com/rfordatascience/tidytuesday/master/data/2020/2020-02-11/hotels.csv"
D3_INDEX = "https://insideairbnb.com/get-the-data/"
HEADERS = {"User-Agent": "smart-hospitality-research-demo/1.0"}


def download(url, dest):
    print(f"Downloading {url}\n  -> {dest}")
    with requests.get(url, stream=True, timeout=120, headers=HEADERS) as r:
        r.raise_for_status()
        tmp = dest.with_suffix(dest.suffix + ".part")
        with open(tmp, "wb") as f:
            for chunk in r.iter_content(1 << 20):
                f.write(chunk)
        tmp.replace(dest)


def latest_bangkok_snapshot():
    html = requests.get(D3_INDEX, timeout=60, headers=HEADERS).text
    links = re.findall(r"https://data\.insideairbnb\.com/thailand/central-thailand/bangkok/(\d{4}-\d{2}-\d{2})/data/", html)
    if not links:
        raise RuntimeError("No Bangkok snapshot link found on insideairbnb.com")
    date = max(links)
    return date, f"https://data.insideairbnb.com/thailand/central-thailand/bangkok/{date}/data/"


def main(force=False):
    ok = True
    if force or not D1_BOOKINGS.exists():
        try:
            download(D1_URL, D1_BOOKINGS)
        except Exception as e:  # noqa: BLE001
            ok = False
            print(f"  D1 download failed: {e}")
    else:
        print(f"D1 present: {D1_BOOKINGS}")

    if force or not (D3_LISTINGS.exists() and D3_REVIEWS.exists()):
        try:
            date, base = latest_bangkok_snapshot()
            print(f"Inside Airbnb Bangkok snapshot {date}")
            download(base + "listings.csv.gz", D3_LISTINGS)
            download(base + "reviews.csv.gz", D3_REVIEWS)
        except Exception as e:  # noqa: BLE001
            ok = False
            print(f"  D3 download failed: {e}")
    else:
        print(f"D3 present: {D3_LISTINGS}")

    if D2_REVIEWS.exists():
        print(f"D2 present: {D2_REVIEWS}")
    else:
        print(
            "D2 (Datafiniti Hotel Reviews) needs a Kaggle account. Download\n"
            "  https://www.kaggle.com/datasets/datafiniti/hotel-reviews\n"
            f"and save the CSV as {D2_REVIEWS}.\n"
            "Until then the review models train on a clearly labelled SYNTHETIC demo corpus."
        )
    return ok


if __name__ == "__main__":
    sys.exit(0 if main(force="--force" in sys.argv) else 1)
