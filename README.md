# StayWise · Smart Hospitality Management System

An end-to-end platform for **traveller recommendation, dynamic pricing and manager analytics**, built from the
research papers *"Design and Implementation of a Smart Hospitality Management System: Traveller Recommendation,
Dynamic Pricing and Manager Analytics"* and *"Smart Hospitality Management System: An End-to-End Platform for
Traveller Recommendation, Dynamic Pricing and Manager Analytics"*.

It combines a **Traveller portal**, a **Manager portal**, an **Administrator/KYC workflow**, a **Node.js REST API**,
a **PostgreSQL** database and a separate **Python ML service**, and demonstrates research features F1–F15.

## Architecture

```
React SPA  ──HTTPS/JSON+JWT──▶  Node.js/Express API  ──SQL──▶  PostgreSQL
                                        │
                                        └──HTTP/JSON──▶  Python FastAPI ML service ◀── models trained offline
```
Details: [docs/architecture.md](docs/architecture.md)

## Technology stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, React Router 6, Vite, Axios, Recharts, Leaflet + OpenStreetMap tiles, Photo Sphere Viewer (360°), react-hot-toast, Vitest |
| Backend | Node.js, Express, Sequelize + PostgreSQL, JWT, bcrypt (bcryptjs), express-validator, multer, helmet, CORS, rate limiting, Swagger UI, Jest + Supertest |
| ML | Python, FastAPI, pandas, NumPy, scikit-learn, XGBoost, joblib, pytest |
| Infra | SQL migrations, demo seed, docker-compose, embedded-postgres dev option |

## Features

| # | Feature | Where |
|---|---|---|
| F1 | Traveller login, profile, preferences (budget, area, room type, facilities, aspect weights, interests, travellers, duration) | `/traveller/profile` |
| F2 | Journey planner: day-by-day itinerary using nearby POIs, budget (hard constraint), distance, interests, weather (rain → indoor), public holidays | `/traveller/planner` |
| F3 | Hybrid recommender: TF-IDF content + item-item collaborative + aspect score, cold-start re-weighting, readable reasons | `/traveller/recommendations` |
| F4 | Review AI: sentiment (NB / Linear SVM / LR compared), six aspect scores, rating-text inconsistency flags + admin moderation | hotel page → Reviews, `/admin/dashboard` |
| F5 | 360° room and lobby tours (drag, zoom, fullscreen); demo panoramas clearly labelled | hotel page |
| F6 | Transparent Green Score (5 × 20 points with evidence) | hotel page → Green score |
| F7 | Nearby services by category and radius on a Leaflet map (OSM or seeded, cached) | hotel page → Nearby |
| F8 | Booking with Q-learning dynamic pricing, signed quotes, transaction-safe booking, history, cancellation | hotel page → Check price, `/traveller/bookings` |
| F9 | Chatbot: keyword + TF-IDF intents, answers only from database lookups | floating button, `/traveller/chat` |
| F10 | Manager registration (PENDING), KYC upload, admin approve/reject, rejection reason + resubmission, live status check | `/manager/kyc`, `/admin/kyc` |
| F11 | Hotel & room CRUD, panorama upload, calendar price overrides | `/manager/hotels`, `/manager/rooms` |
| F12 | Analytics: cancellation (LR/RF/XGB), ADR (mean/Ridge/RF/XGB), weekly demand (mean/seasonal naive/harmonic/GB) | `/manager/dashboard`, `/manager/analytics` |
| F13 | Neighbourhood growth prediction (Gradient Boosting on Inside Airbnb Bangkok) | `/manager/growth` |
| F14 | Hotel inventory with low-stock and expiry alerts | `/manager/inventory` |
| F15 | Restaurant inventory with low-stock, expiring and expired alerts | `/manager/restaurant-inventory` |
| — | Manager booking management: search/filter reservations, cancel with a reason (inventory released), complete stays | `/manager/bookings` |
| — | Admin platform management: system analytics, users & managers (suspend/reactivate), hotel listings (hide/restore), booking monitoring, activity log | `/admin/*` |

F16 (food-waste prediction) is intentionally not implemented, as in the paper.

## User roles

* **Traveller** — search, recommendations, planner, reviews, 360° tours, booking, chatbot.
* **Manager** — must pass KYC first; then hotels, rooms, pricing, analytics, growth, inventories.
* **Administrator** — reviews KYC documents, approves/rejects managers, manages users and hotel listings, monitors bookings, views platform analytics and the activity log, moderates flagged reviews.

The login page has separate **Traveller / Manager / Admin** options. Admin accounts are created with `npm run admin:create` (see [docs/setup.md](docs/setup.md)), never through public registration.

Authorisation is enforced in the React router **and** on every API call (JWT + role + KYC status).

## Quick start (local)

Full guide: [docs/setup.md](docs/setup.md).

```bash
cp .env.example .env                     # set JWT_SECRET, QUOTE_SECRET, DEMO_PASSWORD, DB passwords

# database (no PostgreSQL installed? this runs a real one)
cd backend && npm install && npm run db:embedded         # terminal 1, keep open

# ML service
cd ml-service && pip install -r requirements.txt
python -m datasets.download_datasets && python -m training.train_all
uvicorn app.main:app --port 8000                          # terminal 2

# API
cd backend && npm run db:migrate && npm run db:seed && npm run dev   # terminal 3

# UI
cd frontend && npm install && npm run dev                 # terminal 4 → http://localhost:5173
```

Docker alternative: `docker compose up --build` plus the one-time steps in [docs/setup.md](docs/setup.md#6-docker-alternative).

## Environment variables

See [.env.example](.env.example). Key ones: `DATABASE_URL`, `DATABASE_URL_TEST`, `JWT_SECRET`, `QUOTE_SECRET`,
`ML_SERVICE_URL`, `PORT`, `FRONTEND_URL` (CORS), `DEMO_PASSWORD`, `MAX_UPLOAD_MB`, `EXPIRY_ALERT_DAYS`,
`ENABLE_EXTERNAL_APIS`, `OPENSTREETMAP_URL`, `WEATHER_API_URL`, `HOLIDAY_API_URL`, `CURRENCY_CODE`,
`EUR_PER_CURRENCY_UNIT`, `VITE_API_URL`. No secrets are hard-coded; `.env` is git-ignored.

## Demo credentials (local demo only)

All seeded accounts use the password you set in `DEMO_PASSWORD`. The seed refuses to run with `NODE_ENV=production`.

| Role | Email | Notes |
|---|---|---|
| Admin | `admin@demo.local` | |
| Manager (approved) | `manager@demo.local` | owns 5 demo hotels |
| Manager (approved) | `manager2@demo.local` | owns 3 demo hotels |
| Manager (KYC pending) | `pending.manager@demo.local` | has documents awaiting admin review |
| Manager (new) | `new.manager@demo.local` | pending, no documents yet |
| Traveller | `traveller@demo.local` | preferences, ratings (collaborative filtering active), bookings, favourites |
| Traveller (new) | `newtraveller@demo.local` | no history → cold-start recommendations |
| Guests | `guest01…guest40@demo.local` | authors of demo reviews/bookings |

## API documentation

* Swagger UI: `http://localhost:4000/api/docs` (spec: [docs/openapi.yaml](docs/openapi.yaml))
* Summary tables: [docs/api.md](docs/api.md)
* ML service endpoints: [docs/ml.md](docs/ml.md#endpoints)

## ML models & results

Actual results of local training (`ml-service/evaluation/*.json`), next to the papers' reference values:

| Module | Local result | Paper reference |
|---|---|---|
| Cancellation (D1, time split) | RF ROC-AUC 0.796 · XGBoost ROC-AUC 0.796, F1 0.618 | RF ROC-AUC ≈ 0.799 · XGB F1 ≈ 0.470 |
| ADR (D1) | RF MAE €21.62 (baseline €29.99) | RF MAE ≈ €21.13 |
| Weekly demand, City Hotel | GB MAPE 7.5 % | GB MAPE ≈ 6.4 % |
| Review sentiment | macro-F1 ≈ 0.70 **on a synthetic corpus** (D2 not downloadable automatically) | macro-F1 ≈ 0.631 |
| Rating-text inconsistency | AUC 0.97 **synthetic** | AUC ≈ 0.962 |
| Q-learning pricing (simulated) | +13.8 % revenue vs fixed (driven by assumed elasticities) | ≈ +2.6 % |
| Neighbourhood growth (D3) | log-growth MAE 0.32 vs 0.42 no-change baseline | — |

D1 cleaning reproduces the paper's **87,228** records. Full description of every model, input, output and
metric: [docs/ml.md](docs/ml.md). Database: [docs/database.md](docs/database.md).

## Tests

| Suite | Command | Covers |
|---|---|---|
| Backend (38) | `cd backend && npm test` | auth, RBAC, KYC workflow & private documents, hotel/room CRUD, calendar, quotes, **concurrent double-booking prevention**, frozen prices, cancellation, inventory alerts, planner budget, role-aware login, full KYC approve/reject/resubmit flow, manager booking management, admin users/hotels/bookings/analytics, suspension, hidden listings |
| ML (18) | `cd ml-service && python -m pytest tests` | model loading, every prediction endpoint, recommender cold/warm start, inconsistency flag, pricing & demand bucket, green score |
| Frontend (7) | `cd frontend && npm test` | route guards per role/KYC status, login portal selector, pricing explanation |

End-to-end flows (traveller search → quote → booking; manager pages and analytics; admin KYC approval) were
exercised in a real browser during development; they are not part of the automated suites.

## Screenshots

| | |
|---|---|
| ![Traveller dashboard](docs/screenshots/traveller-dashboard.png) | ![Dynamic price quote](docs/screenshots/dynamic-pricing.png) |
| ![Review analysis](docs/screenshots/review-analysis.png) | ![360° tour](docs/screenshots/panorama.png) |
| ![Trip planner](docs/screenshots/planner.png) | ![Manager dashboard](docs/screenshots/manager-dashboard.png) |
| ![Model evaluation](docs/screenshots/model-evaluation.png) | ![Admin KYC review](docs/screenshots/admin-kyc.png) |

All hotels, reviews, places and panoramas in the screenshots are **demo data**.

## Known limitations

* Reviews model trained on a synthetic corpus until the Datafiniti CSV is placed (see [data/README.md](data/README.md)).
* Pricing elasticities are assumptions; the simulated uplift is not evidence of real revenue gains.
* D1-trained models (cancellation, ADR, demand) are applied to platform bookings via a documented feature mapping
  and FX conversion; ADR forecasts transfer D1's seasonal shape, which reflects Portugal, not Bangkok.
* Offline mode uses seeded POIs, monthly climate normals and fixed-date holidays (lunar holidays missing).
* No payment processing: bookings are confirmed "pay at hotel".
* The chatbot is intent-based (no generative model); it handles the listed intents and says so otherwise.
* Docker files were written but not executed on the development machine (Docker unavailable there).

## Research dataset limitations

* Inside Airbnb (D3) is a proxy of private accommodation, not hotels.
* D1 covers only two Portuguese hotels (2015–2017).
* Demo hotels are fictional properties placed in real Bangkok neighbourhoods to match D3.

## Future improvements

* Train the review model on Datafiniti (or a multilingual corpus) and add transformer-based aspect extraction.
* Learn price elasticity from real booking/price logs; replace tabular Q-learning with a function approximator.
* Payment gateway integration, email notifications, refresh-token rotation.
* Scheduled jobs (cron) for refresh tasks and OSM cache warming; Redis caching for hot endpoints.
* Playwright end-to-end tests in CI.
