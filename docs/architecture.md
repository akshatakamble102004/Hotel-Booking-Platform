# Architecture

```
┌──────────────────────────────┐   HTTPS / JSON (JWT)   ┌──────────────────────────────┐   SQL (Sequelize)   ┌──────────────┐
│ React SPA (Vite)             │ ─────────────────────▶ │ Node.js + Express REST API   │ ──────────────────▶ │ PostgreSQL   │
│ Traveller / Manager / Admin  │                        │ auth · RBAC · validation     │                     │ 17 tables    │
│ Recharts · Leaflet/OSM ·     │ ◀───────────────────── │ transactions · business rules│ ◀────────────────── │              │
│ Photo Sphere Viewer (360°)   │                        └──────────────┬───────────────┘                     └──────────────┘
└──────────────────────────────┘                                       │ HTTP / JSON (internal)
                                                                       ▼
                                                        ┌──────────────────────────────┐   joblib   ┌──────────────────┐
                                                        │ Python ML service (FastAPI)  │ ◀───────── │ saved_models/    │
                                                        │ online inference only        │            │ trained OFFLINE  │
                                                        └──────────────────────────────┘            └──────────────────┘
                                                                                                        ▲  training/*.py
External open data (optional, ENABLE_EXTERNAL_APIS=true):                                               │  preprocessing/*.py
  OpenStreetMap Overpass (POIs) · Open-Meteo (weather) · Nager.Date (holidays)                          │  datasets D1 · D2 · D3
```

## Principles

* **The browser never touches the database.** The SPA only calls `/api/*`; the backend owns every rule.
* **Authorisation happens twice.** React route guards improve UX; the backend re-checks JWT, role and
  KYC status on every request (`middleware/auth.js`), loading the current user row each time so an
  approval or rejection applies immediately.
* **Offline training, online inference.** `ml-service/training/*` builds model bundles once; the FastAPI
  app loads them on first use and keeps them in memory (`inference/registry.py`). No request retrains a model.
* **Precomputed where expensive.** Review sentiment/aspects, Green Scores and neighbourhood growth are
  computed by a batch job (`backend/src/jobs/refresh.js`) and stored in PostgreSQL. New reviews and hotel
  edits trigger a best-effort incremental refresh.
* **Fail honestly.** If the ML service is down, endpoints return `503 The ML service is currently unavailable`
  and the UI shows an "ML unavailable" notice. No prediction is ever invented.
* **Demo data is labelled.** Seeded rows carry `is_demo = true` and the UI shows a `DEMO DATA` badge; demo
  panoramas have "DEMO PANORAMA" painted into the image.

## Request flows

### Dynamic price quote and booking (F8)
1. `GET /hotels/:id/rooms/:roomId/quote` — backend validates the stay, ensures calendar rows exist, reads
   per-night availability, hotel occupancy and public holidays, then calls `POST /pricing/quote` on the ML
   service with `(days_before, remaining_units, total_units, occupancy_rate, is_weekend, is_holiday)` per night.
2. The ML service derives the demand bucket from booking pace and returns the Q-table's greedy multiplier.
3. The backend computes `price = base (or manager override) × multiplier`, returns the explanation and a
   **signed quote token** (JWT signed with `QUOTE_SECRET`, 15 min) containing the exact nightly prices.
4. `POST /bookings { quoteToken }` runs one PostgreSQL transaction:
   `SELECT … FROM room_calendar … ORDER BY date FOR UPDATE` → check every night has a unit → decrement →
   insert booking + `booking_nights` (prices frozen) → commit. Concurrent requests for the last unit block on the
   row locks; exactly one succeeds and the others get `409 Room is no longer available`. A unique index on
   `pricing_details->>'quoteId'` prevents replaying a quote. `CHECK (units_available >= 0)` is the final guard.

### Recommendations (F3)
Backend gathers preferences, hotel summaries (SQL aggregate), aspect scores and the user–item rating matrix
(from reviews) → `POST /recommend` → hybrid scores + reasons → enriched with hotel cards.

### KYC (F10)
Manager registers (`manager_status = PENDING`) → uploads documents (multer, MIME + magic-byte check, size
limit, random file names, stored in `backend/storage/kyc`, never statically served) → admin views them through
`GET /api/kyc/:id/documents/:which` (JWT + role/ownership check, `Cache-Control: no-store`) → approve/reject in
one transaction that updates both `kyc_requests` and `users.manager_status`.

## Code layout

| Layer | Path | Contents |
|---|---|---|
| Frontend | `frontend/src` | `pages/{public,traveller,manager,admin}`, `layouts`, `components`, `services/api.js`, `context/AuthContext.jsx`, `routes/ProtectedRoute.jsx`, `hooks/useApi.js` |
| Backend | `backend/src` | `routes` (+validators) → `controllers` → `services` (business logic) → `models` (Sequelize); `middleware` (auth, validation, uploads, errors); `db` (migrate, seed); `jobs/refresh.js` |
| Database | `database/` | `migrations/*.sql` (applied in order by `npm run db:migrate`), `seed/*.json` demo fixtures |
| ML | `ml-service/` | `preprocessing`, `training`, `inference`, `app` (FastAPI), `evaluation` (metrics JSON), `saved_models`, `datasets` |
