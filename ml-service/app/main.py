"""Smart Hospitality ML service (FastAPI). Serves offline-trained models; never retrains per request.

    uvicorn app.main:app --port 8000      (run from the ml-service directory)
"""
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse

from app import schemas
from inference import booking_models, green, pricing, recommender, registry
from inference.review_analysis import ReviewAnalyzer

app = FastAPI(title="Smart Hospitality ML Service", version="1.0.0")
_review_analyzer = {}


@app.exception_handler(registry.ModelNotTrained)
async def not_trained(_: Request, exc: registry.ModelNotTrained):
    return JSONResponse(status_code=503, content={"detail": str(exc)})


def analyzer():
    bundle = registry.get("reviews")
    if _review_analyzer.get("version") != bundle["version"]:
        _review_analyzer.update(version=bundle["version"], instance=ReviewAnalyzer(bundle))
    return _review_analyzer["instance"]


@app.get("/health")
def health():
    return {"status": "ok", "models": registry.status()}


@app.get("/models/metrics")
def models_metrics():
    """Actual locally evaluated metrics written by the training scripts (with paper references)."""
    return registry.metrics()


@app.post("/predict/cancellation")
def predict_cancellation(req: schemas.CancellationRequest):
    b, preds = booking_models.predict_cancellation(req.bookings)
    return {"model": b["model_name"], "model_version": b["version"], "predictions": preds}


@app.post("/predict/adr")
def predict_adr(req: schemas.AdrRequest):
    b, preds = booking_models.predict_adr(req.items)
    return {"model": b["model_name"], "model_version": b["version"], "currency": "EUR", "predictions": preds}


@app.post("/predict/adr/seasonal-index")
def adr_seasonal_index(req: schemas.SeasonalIndexRequest):
    if any(m < 1 or m > 12 for m in req.months):
        raise HTTPException(400, "months must be 1-12")
    b, idx = booking_models.adr_seasonal_index(req.months, req.hotel)
    return {"model": b["model_name"], "model_version": b["version"], "indices": idx}


@app.post("/predict/demand")
def predict_demand(req: schemas.DemandRequest):
    b, forecast = booking_models.forecast_demand([h.model_dump() for h in req.history], req.horizon)
    return {"model": b["model_name"], "model_version": b["version"], "forecast": forecast,
            "method": "Gradient Boosting on mean-normalised weekly arrivals (trained on D1), recursive multi-step"}


@app.post("/review/analyze")
def review_analyze(req: schemas.ReviewAnalyzeRequest):
    a = analyzer()
    return {"model": a.model_name, "model_version": a.version, "results": a.analyze([r.model_dump() for r in req.reviews])}


@app.post("/pricing/quote")
def pricing_quote(req: schemas.PricingRequest):
    b, nights = pricing.quote([n.model_dump() for n in req.nights])
    return {"policy_version": b["version"], "nights": nights, "actions": b["actions"],
            "explanation": "Greedy action of a Q-learning agent; state = (days before arrival, rooms remaining, demand)"}


@app.post("/green/score")
def green_score(req: schemas.GreenRequest):
    return {"scores": green.score_hotels([h.model_dump() for h in req.hotels]), "method": green.METHOD}


@app.post("/recommend")
def recommend(req: schemas.RecommendRequest):
    return recommender.recommend_hotels(
        req.user_id, req.preferences, [h.model_dump() for h in req.hotels], [r.model_dump() for r in req.ratings], req.top_k,
    )


@app.get("/growth/predict")
@app.post("/growth/predict")
def growth_predict():
    """Precomputed (batch) next-quarter neighbourhood forecasts from the growth model."""
    b = registry.get("growth")
    return {"period": b["forecast"]["period"], "model_version": b["version"], "data_source": b["data_source"], "rows": b["forecast"]["rows"]}
