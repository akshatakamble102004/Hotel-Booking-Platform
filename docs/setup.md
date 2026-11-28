# Setup

Requirements: **Node.js 20+**, **Python 3.10+**, and PostgreSQL 13+ (or Docker, or the embedded option below).

## 1. Configure

```bash
cp .env.example .env
```
Fill in at least:
* `JWT_SECRET`, `QUOTE_SECRET` — long random strings:
  `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
* `DATABASE_URL`, `DATABASE_URL_TEST` — the test database is wiped by `npm test`
* `DEMO_PASSWORD` — password given to all seeded demo accounts (min 8 chars)
* `POSTGRES_PASSWORD` / `EMBEDDED_PG_PASSWORD` and the matching password inside the two URLs

## 2. Database

Pick one:

**A. Existing PostgreSQL** — create `hospitality` and `hospitality_test` databases and point the URLs at them.

**B. No PostgreSQL installed (Windows/macOS/Linux)** — a real PostgreSQL server via the `embedded-postgres` dev dependency:
```bash
cd backend
npm install
npm run db:embedded      # keep this terminal open; creates hospitality + hospitality_test on EMBEDDED_PG_PORT
```

**C. Docker** — see section 6.

## 3. ML service

```bash
cd ml-service
pip install -r requirements.txt
python -m datasets.download_datasets     # D1 + D3 (≈130 MB). D2: see data/README.md
python -m training.train_all             # preprocessing + training (~15 min); writes saved_models/ + evaluation/
python -m evaluation.report              # optional: print results vs paper references
uvicorn app.main:app --port 8000
```

## 4. Backend

```bash
cd backend
npm install
npm run db:migrate
npm run db:seed          # demo data; with the ML service running it also computes sentiment, aspects, green scores, growth
npm run dev              # http://localhost:4000/api  ·  Swagger UI: http://localhost:4000/api/docs
```
If the ML service was not running during seeding: `npm run jobs:refresh`.

**Your own administrator account** (admins cannot self-register on the website):
```bash
# bash / Git Bash
ADMIN_PASSWORD='ChooseAStrongPass1' npm run admin:create -- --email you@example.com --name "Your Name"
# PowerShell
$env:ADMIN_PASSWORD='ChooseAStrongPass1'; npm run admin:create -- --email you@example.com --name "Your Name"
```
Then log in with the **🛡️ Admin** option on the login page. Running the command again for the same email resets that admin's password.

## 5. Frontend

```bash
cd frontend
npm install
npm run dev              # http://localhost:5173
```
`VITE_API_URL` (root `.env`) points the SPA at the API. Demo panoramas are already in `frontend/public/panoramas`;
regenerate with `npm run panoramas` (needs numpy + pillow).

## 6. Docker (alternative)

```bash
docker compose up --build -d
docker compose run --rm ml-service python -m datasets.download_datasets
docker compose run --rm ml-service python -m training.train_all
docker compose restart ml-service
docker compose run --rm backend npm run db:seed
```
Frontend: http://localhost:8080 · API: http://localhost:4000/api. Keep `NODE_ENV=development` in `.env` for seeding
(the seed refuses to run in production). *The compose file was written for this project but could not be
run on the development machine (Docker was not installed there).*

## 7. Tests

```bash
cd backend && npm test          # Jest + Supertest against DATABASE_URL_TEST (38 tests)
cd ml-service && python -m pytest tests   # 18 tests, needs trained models
cd frontend && npm test         # Vitest: route guards, login portal selector, pricing explanation (7 tests)
```

## 8. Optional live open data

Set `ENABLE_EXTERNAL_APIS=true` to use OpenStreetMap Overpass (nearby places, cached in `poi_cache` for 7 days),
Open-Meteo (weather for trips within 16 days) and Nager.Date (public holidays, `HOLIDAY_COUNTRY_CODE`).
Without it everything runs offline on seeded/fallback data, labelled as such in the UI.
After enabling it, `npm run jobs:refresh` recomputes Green Scores with real transport/park distances.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Missing required environment variable …` | fill `.env` (root of the repo) |
| UI shows "ML service is currently unavailable" | start `uvicorn` in `ml-service`; check `ML_SERVICE_URL` |
| `Model 'x' is not trained` (503) | `python -m training.train_all` |
| No sentiment / green scores / growth in the UI | `cd backend && npm run jobs:refresh` with the ML service running |
| Port 4000/5432 in use | change `PORT` / `EMBEDDED_PG_PORT` and the URLs |
