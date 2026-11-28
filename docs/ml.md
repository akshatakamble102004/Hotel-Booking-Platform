# Machine learning service

Python 3.10 · FastAPI · pandas · NumPy · scikit-learn · XGBoost · joblib. Random seed 42 everywhere.

```
ml-service/
  datasets/download_datasets.py   D1 + D3 download (D2 must be placed manually)
  preprocessing/                  preprocess_booking.py · preprocess_reviews.py · preprocess_listings.py · synthetic.py
  training/                       train_{cancellation,adr,demand,reviews,pricing,growth}.py · train_all.py
  inference/                      registry.py (model loading) · booking_models.py · review_analysis.py · pricing.py · recommender.py · green.py
  app/                            main.py (FastAPI endpoints) · schemas.py (request validation)
  evaluation/                     *_metrics.json (actual local results) · report.py
  saved_models/                   *.joblib bundles (generated)
```

```bash
python -m datasets.download_datasets   # D1 + D3
python -m training.train_all           # preprocessing + all models (~15 min on a laptop; pricing is the slowest)
python -m evaluation.report            # print metrics next to the paper references
uvicorn app.main:app --port 8000
python -m pytest tests                 # endpoint + model-loading tests
```

## Datasets

| ID | Dataset | Used for | Availability in this build |
|---|---|---|---|
| D1 | Hotel Booking Demand (119,390 rows, 2015-07 → 2017-08) | cancellation, ADR, demand, pricing calibration | **Real**, downloaded from the public TidyTuesday mirror. Cleaning gives **87,228** rows, matching the paper. |
| D2 | Datafiniti Hotel Reviews | sentiment, aspects, inconsistency | Needs a Kaggle login → place manually. Until then a **clearly labelled synthetic corpus** (`preprocessing/synthetic.py`) is used and every metric carries `data_source: synthetic-demo`. |
| D3 | Inside Airbnb Bangkok | neighbourhood growth (proxy) | **Real**, latest snapshot downloaded automatically (30,889 listings, 672,605 dated reviews, 49 neighbourhoods). |
| D4 | OpenStreetMap | nearby services, planner, green-score location inputs | Live via Overpass when `ENABLE_EXTERNAL_APIS=true`; otherwise seeded demo POIs. |
| D5 | Open-Meteo | planner weather | Live when enabled (≤16 days ahead); otherwise monthly climate normals, labelled as such. |
| D6 | Public holidays | planner, pricing demand state | Nager.Date when enabled; otherwise a fixed-date Thai holiday list (lunar holidays omitted). |

## Results (actual local training, `evaluation/*_metrics.json`)

| Module | Data | Models compared | Local result (selected) | Paper reference |
|---|---|---|---|---|
| Cancellation | D1, time split (train 55,596 · test 31,632 = arrivals ≥ 2017-01-01) | LR · RF · XGBoost | RF ROC-AUC **0.796**; XGBoost ROC-AUC **0.796**, F1 **0.618** (selected, by ROC-AUC) | RF ROC-AUC ≈ 0.799, XGB F1 ≈ 0.470 |
| ADR | D1 non-cancelled, ADR > 0, time split (train 40,560 · test 21,186) | hotel-month mean · Ridge · RF · XGBoost | RF MAE **€21.62**, RMSE 29.66, R² 0.692 (selected, by MAE); baseline MAE €29.99 | RF MAE ≈ €21.13 |
| Weekly demand | D1 weekly arrivals (112 weeks per hotel), last 16 held out | mean · seasonal naive · harmonic regression · Gradient Boosting | City Hotel GB MAPE **7.5 %** (seasonal naive 7.6 %, harmonic 13.0 %, mean 24.3 %); Resort Hotel GB 9.2 % (mean 6.7 % wins there) | City Hotel GB MAPE ≈ 6.4 % |
| Review sentiment | **synthetic demo corpus** | NB · Linear SVM · LR | macro-F1 0.69–0.70 — *not comparable to the paper* | macro-F1 ≈ 0.631 |
| Inconsistency | same, 10 % of polar test reviews get the opposite rating | — | ROC-AUC **0.972** — *synthetic, not comparable* | AUC ≈ 0.962 |
| Q-learning pricing | simulator calibrated on D1 | Q-policy vs fixed 1.0× | +13.8 % simulated revenue (Low +1.9 %, Medium +1.1 %, High +32.7 %) | ≈ +2.6 % |
| Growth | D3, test = last labelled quarter | GB vs no-change baseline | log-growth MAE **0.32** vs 0.42; direction accuracy 0.92 | — |

Notes on honesty:
* The pricing uplift depends heavily on the **assumed** price elasticities (D1 has no price-response data).
  With ε = {Low 1.4, Medium 1.0, High 0.6}, fixed 1.0× pricing badly underprices high-demand nights, which
  inflates the uplift. Treat it as a property of the simulator, not a forecast of real revenue.
* Re-run `train_all` after placing the Datafiniti file to get real review metrics; the code path is the same.

## Modules

### Cancellation (`training/train_cancellation.py`)
* Features: 8 categorical (hotel, month, meal, market segment, distribution channel, reserved room type, deposit
  type, customer type) + 16 numeric. **Excluded as leakage:** `reservation_status`, `reservation_status_date`,
  `assigned_room_type`; excluded IDs: `agent`, `company`, `country`.
* One-hot (rare categories grouped) + scaling for LR; `scale_pos_weight` for XGBoost.
* Metrics: accuracy, precision, recall, F1, ROC-AUC. Selection: ROC-AUC.
* Inference `POST /predict/cancellation` → `{probability, risk: LOW|MEDIUM|HIGH}` (thresholds 0.35 / 0.6).
  The backend maps platform bookings to the D1 schema (lead time, nights split weekday/weekend, channel →
  market segment, guest history, ADR converted with `EUR_PER_CURRENCY_UNIT`).

### ADR (`training/train_adr.py`)
* Baseline = training mean per (hotel, arrival month). Ridge / RF / XGBoost on one-hot + numeric features.
* Metrics: MAE, RMSE, R². Selection: MAE.
* Also stores a **month-of-year seasonal index** (prediction for a typical booking per month ÷ annual mean).
  `POST /predict/adr/seasonal-index` lets the backend forecast platform ADR = trailing 12-month ADR × index.

### Weekly demand (`training/train_demand.py`)
* Series: weekly non-cancelled arrivals per D1 hotel; partial first/last weeks dropped.
* Gradient Boosting features: lags 1–3, rolling means 4/8, week-of-year sin/cos — all on the series
  **normalised by its mean**, which makes the model transferable to platform hotels of any size.
* Evaluation: one-step-ahead on the last 16 weeks; metrics MAE, MAPE.
* `POST /predict/demand {history, horizon}` → recursive multi-step forecast.

### Review intelligence (`training/train_reviews.py`, `inference/review_analysis.py`)
* Cleaning: missing text, ratings outside 1–5, texts < 20 chars, duplicates. Labels 1–2 Negative, 3 Neutral, 4–5 Positive.
* TF-IDF (1–2 grams, sublinear tf) + ComplementNB / calibrated LinearSVC / Logistic Regression; split by hotel.
* Selection: mean of macro-F1 and inconsistency ROC-AUC, because the same probabilities drive labels,
  aspect scores and flags (Naive Bayes had competitive F1 but very flat probabilities).
* Aspects: sentences are assigned to Room & Comfort, Staff & Service, Cleanliness, Food & Dining, Location,
  Cost-effectiveness by keyword lexicon; sentence score = 1·P(neg) + 3·P(neu) + 5·P(pos); hotel aspect score =
  sentence-weighted mean (computed in the backend from stored review aspects).
* Inconsistency score = P(text polarity opposite to the stated rating). The flag threshold is **learned** as the
  best-F1 cut-off on the flipped validation reviews, with a floor of 0.5 (the opposite polarity must be more likely than not). 3-star reviews are never flagged. Flagged reviews go to admin moderation.

### Dynamic pricing (`training/train_pricing.py`, `inference/pricing.py`)
* State: days-before bucket {0–1, 2–3, 4–7, 8–14, 15–30, 31+} × rooms-remaining share {≤10 %, ≤25 %, ≤50 %, ≤75 %, >75 %} × demand {Low, Medium, High}.
* Actions: 0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.4. Reward: revenue. Tabular Q-learning, 40,000 episodes, ε-greedy.
* Simulator calibration from D1: arrival timing of requests = empirical lead-time distribution; demand levels =
  mean weekly arrivals of D1 terciles. Conversion = 0.8·exp(−ε(m−1)) (assumption).
* Online demand bucket = booking pace: hotel occupancy vs the occupancy typically reached at that lead time
  (from the D1 lead-time CDF), ×1.1 weekends, ×1.25 public holidays. States seen < 100 times in training fall back to 1.0×.

### Hybrid recommender (`inference/recommender.py`)
`calculate_content_similarity` (TF-IDF cosine between the preference profile and hotel documents, blended 70/30
with budget fit) · `calculate_collaborative_score` (item-item CF on mean-centred ratings) ·
`calculate_aspect_score` (aspect scores weighted by the traveller's aspect importance) ·
`calculate_hybrid_score` · `recommend_hotels`.
Weights: warm 0.45 / 0.30 / 0.25; **cold start** (< 2 ratings) 0.60 / 0 / 0.40. Output includes component
scores, reasons and matched amenities.

### Green Score (`inference/green.py`)
Rule-based and fully explainable, 5 × 20 points: energy (solar 6, LED 4, smart HVAC 4, efficient appliances 3,
EV 3) · water (low-flow 6, rainwater 5, greywater 5, towel reuse 4) · public transport (20 within 300 m → 0 at
2 km) · walkability (15 for 25+ POIs within 1 km, 5 for a park within 500 m) · sustainability practices &
reviews (plastic-free 4, recycling 3, bicycles 3, up to 10 from positive sustainability mentions in reviews).

### Neighbourhood growth (`training/train_growth.py`)
Quarterly panel per neighbourhood from D3 (review dates as the demand proxy): reviews, active listings, mean
price (THB), entire-home share, rating, 1-quarter and year-on-year growth, quarter seasonality. Target =
next-quarter log growth. GB regressor; forecasts for the next quarter are **precomputed** at training time and
served by `GET /growth/predict`; the backend stores them in `growth_forecasts`. Labels: High ≥ +10 %, Medium ≥ 0,
Low < 0; neighbourhoods with < 30 reviews per quarter are marked low-confidence and ranked last.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | model availability |
| GET | `/models/metrics` | all evaluation reports |
| POST | `/predict/cancellation` | `{bookings:[D1 features]}` |
| POST | `/predict/adr` | `{items:[D1 features]}` → EUR |
| POST | `/predict/adr/seasonal-index` | `{months:[1..12]}` |
| POST | `/predict/demand` | `{history:[{week_start, arrivals}], horizon}` |
| POST | `/review/analyze` | `{reviews:[{id, text, rating?}]}` |
| POST | `/pricing/quote` | `{nights:[state inputs]}` |
| POST | `/green/score` | `{hotels:[inputs]}` |
| POST | `/recommend` | preferences, hotels, ratings |
| GET/POST | `/growth/predict` | precomputed forecast |

If a model bundle is missing, the endpoint answers `503 Model '…' is not trained`.

Food-waste prediction (F16) is intentionally **not** implemented, as in the research paper (no suitable open dataset).
