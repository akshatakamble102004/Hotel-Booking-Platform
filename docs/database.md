# Database (PostgreSQL)

Schema: [`database/migrations/001_init.sql`](../database/migrations/001_init.sql). Migrations are plain SQL
files applied in filename order by `npm run db:migrate`, which records them in `schema_migrations`.
Sequelize models in `backend/src/models` map onto these tables (they never `sync()` the schema).

Migrations: `001_init.sql` (schema) and `002_admin_and_booking_management.sql` (adds `users.is_active`, `hotels.is_active`, `bookings.cancelled_by / cancellation_reason / completed_at`, and the `activity_log` table).

## Entity relationships

```
users ─1:1─ traveller_preferences
users ─1:n─ kyc_requests (manager_id; reviewed_by → users)
users ─1:n─ hotels (manager_id) ─1:n─ rooms ─1:n─ room_calendar
                       │                 └─1:n─ bookings ─1:n─ booking_nights
                       ├─1:n─ reviews (user_id → users, nullable)
                       ├─1:n─ aspect_scores
                       ├─1:1─ green_scores
                       └─1:n─ inventory_items (scope HOTEL | RESTAURANT)
users ─n:m─ hotels via favourites
poi_cache, poi_fetch_log, growth_forecasts, model_predictions (standalone)
```

## Tables

| Table | Purpose | Key columns & constraints |
|---|---|---|
| `users` | All accounts (`is_active` = not suspended) | `role` ∈ TRAVELLER/MANAGER/ADMIN; `manager_status` ∈ PENDING/APPROVED/REJECTED, required for managers only (CHECK); unique `LOWER(email)`; `password_hash` (bcrypt) |
| `traveller_preferences` | F1 preferences | `user_id` unique FK; budget range CHECK `budget_min <= budget_max`; JSONB `facilities`, `interests`, `aspect_weights` |
| `kyc_requests` | F10 KYC submissions | FK `manager_id`, `reviewed_by`; stored file names + MIME types (files live in private storage); `status`, `review_reason`, `reviewed_at`; index on `status` |
| `hotels` | F11 properties (`is_active` = listing visible to travellers) | FK `manager_id` (RESTRICT); lat/lng range CHECKs; JSONB `amenities`, `green_information`; `panorama_url`; check-in/out times; `free_cancellation_hours` |
| `rooms` | Room types | FK `hotel_id` (CASCADE); `capacity` 1–20, `base_price > 0`, `total_units` 1–1000 |
| `room_calendar` | Inventory per room-night | UNIQUE (`room_id`, `date`); `units_available >= 0` CHECK; optional `price` override |
| `bookings` | F8 bookings | FK `user_id`, `room_id` (RESTRICT: history is never deleted); CHECK `check_out > check_in`; `nightly_price` (average) and `total_price` frozen at booking; `status`; `channel`; JSONB `pricing_details` (quote id, policy version); unique partial index on `pricing_details->>'quoteId'` |
| `booking_nights` | Price of each night at booking time | FK `booking_id` (CASCADE); UNIQUE (`booking_id`, `date`); `price`, `multiplier` |
| `reviews` | F4 reviews | `rating` 1–5; `sentiment`, `sentiment_confidence`, `inconsistency_score`, `flagged`, `moderation_status` (VISIBLE/FLAGGED/APPROVED/HIDDEN — flagged reviews are never deleted); JSONB `aspects` |
| `aspect_scores` | Hotel aspect aggregates | UNIQUE (`hotel_id`, `aspect`); `score` 1–5; `number_of_sentences` |
| `green_scores` | F6 Green Score | `hotel_id` unique; `score` 0–100; JSONB `component_values` (points, evidence, inputs, method) |
| `poi_cache` | F7 nearby places | `category`, lat/lng (indexed), `source` demo/osm, unique `external_id` (OSM id), JSONB `metadata` (price level, indoor, interests) |
| `poi_fetch_log` | Which OSM areas were fetched | unique `query_key`; refetched after 7 days |
| `inventory_items` | F14/F15 stock | `scope` HOTEL/RESTAURANT; `quantity`, `reorder_level` ≥ 0; `expiry_date`; index (`hotel_id`, `scope`) |
| `growth_forecasts` | F13 batch output | UNIQUE (`neighbourhood`, `period`); predicted reviews/growth, label, recommendation, rank, model version, data source |
| `favourites` | Saved hotels | PK (`user_id`, `hotel_id`) |
| `activity_log` | Platform activity for admins | `actor_id` → users (SET NULL), `action` (e.g. KYC_APPROVED, BOOKING_CANCELLED, HOTEL_LISTING_HIDDEN), `entity_type`/`entity_id`, JSONB `details`; indexed by time and action |
| `model_predictions` | Audit of ML outputs shown to users | `model_name`, `model_version`, `user_id`, JSONB `input`/`output`, timestamp |

## Integrity rules enforced in the database

* A room-night can never go below zero units (`CHECK`), and bookings lock calendar rows (`FOR UPDATE`).
* Booking prices live in `bookings` + `booking_nights`; changing `rooms.base_price` never touches them.
* Rooms/hotels with bookings cannot be deleted (`ON DELETE RESTRICT`; the API returns 409 with a clear message).
* A quote can be redeemed once (unique partial index).
* Room unit reductions that would make any future night negative are rejected (`calendarService.applyUnitChange`).
