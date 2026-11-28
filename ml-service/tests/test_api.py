"""ML service tests: model loading and every prediction endpoint. Requires trained models
(python -m training.train_all); tests are skipped for any model that is missing."""
import pytest
from fastapi.testclient import TestClient

from app.main import app
from inference import registry

client = TestClient(app)


def needs(name):
    return pytest.mark.skipif(not registry.status()[name], reason=f"{name} model not trained")


def test_health_lists_models():
    r = client.get("/health")
    assert r.status_code == 200
    assert set(r.json()["models"]) == set(registry.MODEL_NAMES)


@pytest.mark.parametrize("name", registry.MODEL_NAMES)
def test_model_bundle_loads(name):
    if not registry.status()[name]:
        pytest.skip("not trained")
    bundle = registry.get(name)
    assert bundle["version"].startswith(name)


@needs("cancellation")
def test_cancellation_prediction():
    r = client.post("/predict/cancellation", json={"bookings": [
        {"hotel": "City Hotel", "lead_time": 300, "deposit_type": "Non Refund", "market_segment": "Groups"},
        {"hotel": "Resort Hotel", "lead_time": 2, "total_of_special_requests": 3, "market_segment": "Direct", "distribution_channel": "Direct"},
    ]})
    assert r.status_code == 200
    p = r.json()["predictions"]
    assert all(0 <= x["probability"] <= 1 for x in p)
    assert p[0]["probability"] > p[1]["probability"]  # long lead + non-refund is the classic high-risk profile
    assert p[0]["risk"] in {"LOW", "MEDIUM", "HIGH"}


@needs("adr")
def test_adr_prediction_and_seasonal_index():
    r = client.post("/predict/adr", json={"items": [{"hotel": "Resort Hotel", "arrival_date_month": "August", "adults": 2}]})
    assert r.status_code == 200 and r.json()["predictions"][0]["adr"] > 0
    s = client.post("/predict/adr/seasonal-index", json={"months": list(range(1, 13))}).json()["indices"]
    assert len(s) == 12 and abs(sum(s) / 12 - 1) < 0.05


@needs("demand")
def test_demand_forecast():
    history = [{"week_start": f"2025-{1 + i // 4:02d}-{1 + (i % 4) * 7:02d}", "arrivals": 40 + (i % 5)} for i in range(20)]
    r = client.post("/predict/demand", json={"history": history, "horizon": 6})
    assert r.status_code == 200
    f = r.json()["forecast"]
    assert len(f) == 6 and all(x["predicted"] >= 0 for x in f)


def test_demand_requires_history():
    assert client.post("/predict/demand", json={"history": [], "horizon": 4}).status_code == 422


@needs("reviews")
def test_review_analysis_flags_inconsistent_review():
    r = client.post("/review/analyze", json={"reviews": [
        {"id": "a", "rating": 5, "text": "The room was extremely dirty and the staff were rude. Terrible, filthy and overpriced."},
        {"id": "b", "rating": 5, "text": "Spotless room, friendly helpful staff and a delicious breakfast. Great location."},
    ]})
    assert r.status_code == 200
    a, b = r.json()["results"]
    assert a["inconsistency"]["score"] > b["inconsistency"]["score"]
    assert a["sentiment"] == "Negative" and b["sentiment"] == "Positive"
    assert "Cleanliness" in a["aspects"] and "Staff & Service" in a["aspects"]
    assert all(1 <= v["score"] <= 5 for v in b["aspects"].values())


@needs("pricing")
def test_pricing_quote_uses_action_space():
    nights = [
        {"date": "2026-12-24", "days_before": 1, "remaining_units": 1, "total_units": 10, "occupancy_rate": 0.9, "is_weekend": True, "is_holiday": True},
        {"date": "2027-03-10", "days_before": 100, "remaining_units": 10, "total_units": 10, "occupancy_rate": 0.0},
    ]
    r = client.post("/pricing/quote", json={"nights": nights})
    assert r.status_code == 200
    out = r.json()["nights"]
    assert all(n["multiplier"] in [0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.4] for n in out)
    assert out[0]["demand_bucket"] == "High"
    assert out[0]["multiplier"] >= out[1]["multiplier"]


def test_green_score_is_transparent():
    r = client.post("/green/score", json={"hotels": [
        {"id": "1", "green_information": {"solar_power": True, "led_lighting": True, "low_flow_fixtures": True},
         "transit_distance_km": 0.2, "park_distance_km": 0.4, "pois_within_1km": 30, "eco_mentions": 3, "eco_positive_mentions": 3},
        {"id": "2"},
    ]})
    assert r.status_code == 200
    a, b = r.json()["scores"]
    assert a["score"] == pytest.approx(sum(c["points"] for c in a["components"].values()), abs=0.2)
    assert all(c["points"] <= c["max"] for c in a["components"].values())
    assert a["score"] > b["score"] and b["score"] == 0


def _hotels():
    return [
        {"id": "1", "name": "Pool Hotel", "neighbourhood": "Watthana", "amenities": ["Swimming pool", "Gym"], "room_types": ["Deluxe"],
         "min_price": 4000, "aspect_scores": {"Cleanliness": 4.8}, "avg_rating": 4.5},
        {"id": "2", "name": "Budget Inn", "neighbourhood": "Bang Na", "amenities": ["Parking"], "room_types": ["Standard"],
         "min_price": 1500, "aspect_scores": {"Cleanliness": 2.5}, "avg_rating": 3.0},
        {"id": "3", "name": "River Suites", "neighbourhood": "Bang Rak", "amenities": ["Spa"], "room_types": ["Suite"],
         "min_price": 12000, "aspect_scores": {"Cleanliness": 4.5}, "avg_rating": 4.6},
    ]


def test_recommend_cold_start_uses_content_and_aspects():
    prefs = {"budget_min": 3000, "budget_max": 6000, "preferred_area": "Watthana", "room_type": "Deluxe",
             "facilities": ["Swimming pool"], "aspect_weights": {"Cleanliness": 5}}
    r = client.post("/recommend", json={"user_id": "u1", "preferences": prefs, "hotels": _hotels(), "ratings": []})
    assert r.status_code == 200
    body = r.json()
    assert body["cold_start"] is True and body["weights"]["collaborative"] == 0
    top = body["recommendations"][0]
    assert top["hotel_id"] == "1"
    assert "Matches your budget" in top["reasons"] and "Swimming pool" in top["matched_amenities"]


def test_recommend_warm_user_uses_collaborative_filtering():
    ratings = [{"user_id": "u1", "hotel_id": "1", "rating": 5}, {"user_id": "u1", "hotel_id": "2", "rating": 1},
               {"user_id": "u2", "hotel_id": "1", "rating": 5}, {"user_id": "u2", "hotel_id": "3", "rating": 5},
               {"user_id": "u2", "hotel_id": "2", "rating": 1}]
    body = client.post("/recommend", json={"user_id": "u1", "hotels": _hotels(), "ratings": ratings}).json()
    assert body["cold_start"] is False
    scores = {x["hotel_id"]: x["collaborative_score"] for x in body["recommendations"]}
    assert scores["3"] > scores["2"]


@needs("growth")
def test_growth_forecast_is_ranked():
    body = client.get("/growth/predict").json()
    ranks = [r["rank"] for r in body["rows"]]
    assert ranks == sorted(ranks) and ranks[0] == 1
    assert {"neighbourhood", "predicted_growth", "growth_label", "recommendation"} <= set(body["rows"][0])


@needs("pricing")
def test_demand_bucket_follows_booking_pace():
    from inference.pricing import demand_bucket
    b = registry.get("pricing")
    # 60 days out a typical night is only partly sold: 60% occupancy then is well ahead of pace.
    assert demand_bucket(b, 60, 0.60, False, False)[0] == "High"
    # On the day of arrival, 10% occupancy is far behind pace.
    assert demand_bucket(b, 0, 0.10, False, False)[0] == "Low"
