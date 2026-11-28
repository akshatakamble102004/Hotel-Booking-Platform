-- Smart Hospitality Management System — initial schema (PostgreSQL 13+)
-- Applied by backend/src/db/migrate.js, which records applied files in schema_migrations.

CREATE TABLE IF NOT EXISTS users (
  id              SERIAL PRIMARY KEY,
  name            VARCHAR(120) NOT NULL,
  email           VARCHAR(255) NOT NULL,
  password_hash   VARCHAR(255) NOT NULL,
  role            VARCHAR(20)  NOT NULL CHECK (role IN ('TRAVELLER', 'MANAGER', 'ADMIN')),
  -- Managers start PENDING and only become APPROVED through the admin KYC review.
  manager_status  VARCHAR(20)  CHECK (manager_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  phone           VARCHAR(30),
  is_demo         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT manager_status_only_for_managers
    CHECK ((role = 'MANAGER') = (manager_status IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users (LOWER(email));

CREATE TABLE IF NOT EXISTS traveller_preferences (
  id              SERIAL PRIMARY KEY,
  user_id         INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  budget_min      NUMERIC(12,2) CHECK (budget_min >= 0),
  budget_max      NUMERIC(12,2) CHECK (budget_max >= 0),
  preferred_area  VARCHAR(120),
  room_type       VARCHAR(60),
  facilities      JSONB NOT NULL DEFAULT '[]'::jsonb,
  aspect_weights  JSONB NOT NULL DEFAULT '{}'::jsonb,
  interests       JSONB NOT NULL DEFAULT '[]'::jsonb,
  travellers      INTEGER CHECK (travellers BETWEEN 1 AND 20),
  trip_duration   INTEGER CHECK (trip_duration BETWEEN 1 AND 60),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT budget_range CHECK (budget_min IS NULL OR budget_max IS NULL OR budget_min <= budget_max)
);

CREATE TABLE IF NOT EXISTS kyc_requests (
  id                      SERIAL PRIMARY KEY,
  manager_id              INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  full_name               VARCHAR(120) NOT NULL,
  phone                   VARCHAR(30) NOT NULL,
  business_name           VARCHAR(160) NOT NULL,
  property_address        TEXT NOT NULL,
  -- Paths are relative to the private KYC storage directory (never web-served directly).
  id_document             VARCHAR(255) NOT NULL,
  id_document_mime        VARCHAR(80) NOT NULL,
  property_document       VARCHAR(255) NOT NULL,
  property_document_mime  VARCHAR(80) NOT NULL,
  status                  VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  reviewed_by             INTEGER REFERENCES users(id) ON DELETE SET NULL,
  review_reason           TEXT,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at             TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS kyc_requests_status_idx ON kyc_requests (status);
CREATE INDEX IF NOT EXISTS kyc_requests_manager_idx ON kyc_requests (manager_id);

CREATE TABLE IF NOT EXISTS hotels (
  id                  SERIAL PRIMARY KEY,
  manager_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  name                VARCHAR(160) NOT NULL,
  description         TEXT NOT NULL DEFAULT '',
  address             TEXT NOT NULL DEFAULT '',
  city                VARCHAR(120) NOT NULL DEFAULT '',
  latitude            DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude           DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  neighbourhood       VARCHAR(120) NOT NULL DEFAULT '',
  star_rating         SMALLINT CHECK (star_rating BETWEEN 1 AND 5),
  amenities           JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- e.g. {"solar_power":true,"led_lighting":true,"low_flow_fixtures":true,...}
  green_information   JSONB NOT NULL DEFAULT '{}'::jsonb,
  image_url           VARCHAR(500),
  panorama_url        VARCHAR(500),
  check_in_time       VARCHAR(5) NOT NULL DEFAULT '14:00',
  check_out_time      VARCHAR(5) NOT NULL DEFAULT '12:00',
  free_cancellation_hours INTEGER NOT NULL DEFAULT 48 CHECK (free_cancellation_hours >= 0),
  is_demo             BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS hotels_manager_idx ON hotels (manager_id);
CREATE INDEX IF NOT EXISTS hotels_neighbourhood_idx ON hotels (neighbourhood);

CREATE TABLE IF NOT EXISTS rooms (
  id            SERIAL PRIMARY KEY,
  hotel_id      INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  room_type     VARCHAR(60) NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  capacity      INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 20),
  base_price    NUMERIC(12,2) NOT NULL CHECK (base_price > 0),
  total_units   INTEGER NOT NULL CHECK (total_units BETWEEN 1 AND 1000),
  amenities     JSONB NOT NULL DEFAULT '[]'::jsonb,
  panorama_url  VARCHAR(500),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS rooms_hotel_idx ON rooms (hotel_id);

-- One row per room type per night. units_available can never go negative: the CHECK is a
-- last line of defence behind the row-locking booking transaction.
CREATE TABLE IF NOT EXISTS room_calendar (
  id               SERIAL PRIMARY KEY,
  room_id          INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  date             DATE NOT NULL,
  units_available  INTEGER NOT NULL CHECK (units_available >= 0),
  price            NUMERIC(12,2) CHECK (price > 0), -- optional manager override of base price
  UNIQUE (room_id, date)
);

CREATE TABLE IF NOT EXISTS bookings (
  id              SERIAL PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  room_id         INTEGER NOT NULL REFERENCES rooms(id) ON DELETE RESTRICT,
  check_in        DATE NOT NULL,
  check_out       DATE NOT NULL,
  guests          INTEGER NOT NULL CHECK (guests BETWEEN 1 AND 20),
  nightly_price   NUMERIC(12,2) NOT NULL CHECK (nightly_price > 0), -- average quoted nightly price
  total_price     NUMERIC(12,2) NOT NULL CHECK (total_price > 0),
  status          VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('CONFIRMED', 'CANCELLED', 'COMPLETED')),
  channel         VARCHAR(30) NOT NULL DEFAULT 'Direct',
  pricing_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_demo         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cancelled_at    TIMESTAMPTZ,
  CONSTRAINT booking_dates CHECK (check_out > check_in)
);
CREATE INDEX IF NOT EXISTS bookings_user_idx ON bookings (user_id);
CREATE INDEX IF NOT EXISTS bookings_room_dates_idx ON bookings (room_id, check_in);
CREATE INDEX IF NOT EXISTS bookings_status_idx ON bookings (status);
-- A signed price quote can be redeemed for at most one booking.
CREATE UNIQUE INDEX IF NOT EXISTS bookings_quote_id_idx ON bookings ((pricing_details->>'quoteId'))
  WHERE pricing_details ? 'quoteId';

-- Price of every night frozen at booking time (rule: historical prices never change).
CREATE TABLE IF NOT EXISTS booking_nights (
  id          SERIAL PRIMARY KEY,
  booking_id  INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  date        DATE NOT NULL,
  price       NUMERIC(12,2) NOT NULL CHECK (price > 0),
  multiplier  NUMERIC(4,2) NOT NULL,
  UNIQUE (booking_id, date)
);

CREATE TABLE IF NOT EXISTS reviews (
  id                    SERIAL PRIMARY KEY,
  hotel_id              INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  user_id               INTEGER REFERENCES users(id) ON DELETE SET NULL,
  rating                SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title                 VARCHAR(200) NOT NULL DEFAULT '',
  text                  TEXT NOT NULL,
  sentiment             VARCHAR(10) CHECK (sentiment IN ('Positive', 'Neutral', 'Negative')),
  sentiment_confidence  NUMERIC(5,4),
  inconsistency_score   NUMERIC(5,4),
  flagged               BOOLEAN NOT NULL DEFAULT FALSE,
  -- Suspicious reviews are flagged for moderation, never auto-deleted.
  moderation_status     VARCHAR(20) NOT NULL DEFAULT 'VISIBLE' CHECK (moderation_status IN ('VISIBLE', 'FLAGGED', 'APPROVED', 'HIDDEN')),
  aspects               JSONB NOT NULL DEFAULT '{}'::jsonb,
  analyzed_at           TIMESTAMPTZ,
  is_demo               BOOLEAN NOT NULL DEFAULT FALSE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS reviews_hotel_idx ON reviews (hotel_id);
CREATE INDEX IF NOT EXISTS reviews_user_idx ON reviews (user_id);

CREATE TABLE IF NOT EXISTS aspect_scores (
  id                   SERIAL PRIMARY KEY,
  hotel_id             INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  aspect               VARCHAR(40) NOT NULL,
  score                NUMERIC(3,2) NOT NULL CHECK (score BETWEEN 1 AND 5),
  number_of_sentences  INTEGER NOT NULL DEFAULT 0,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (hotel_id, aspect)
);

CREATE TABLE IF NOT EXISTS green_scores (
  id                SERIAL PRIMARY KEY,
  hotel_id          INTEGER NOT NULL UNIQUE REFERENCES hotels(id) ON DELETE CASCADE,
  score             NUMERIC(5,2) NOT NULL CHECK (score BETWEEN 0 AND 100),
  component_values  JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS poi_cache (
  id          SERIAL PRIMARY KEY,
  category    VARCHAR(40) NOT NULL,
  name        VARCHAR(200) NOT NULL,
  latitude    DOUBLE PRECISION NOT NULL,
  longitude   DOUBLE PRECISION NOT NULL,
  metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,
  source      VARCHAR(20) NOT NULL DEFAULT 'demo' CHECK (source IN ('demo', 'osm')),
  external_id VARCHAR(60) UNIQUE,
  fetched_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS poi_cache_category_idx ON poi_cache (category);
CREATE INDEX IF NOT EXISTS poi_cache_lat_lng_idx ON poi_cache (latitude, longitude);

-- Remembers which live OpenStreetMap areas were fetched, so repeated lookups hit the cache.
CREATE TABLE IF NOT EXISTS poi_fetch_log (
  id          SERIAL PRIMARY KEY,
  query_key   VARCHAR(120) NOT NULL UNIQUE,
  fetched_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id             SERIAL PRIMARY KEY,
  hotel_id       INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  scope          VARCHAR(20) NOT NULL CHECK (scope IN ('HOTEL', 'RESTAURANT')),
  name           VARCHAR(160) NOT NULL,
  category       VARCHAR(60) NOT NULL DEFAULT 'General',
  quantity       NUMERIC(12,2) NOT NULL CHECK (quantity >= 0),
  unit           VARCHAR(30) NOT NULL,
  reorder_level  NUMERIC(12,2) NOT NULL CHECK (reorder_level >= 0),
  expiry_date    DATE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS inventory_hotel_scope_idx ON inventory_items (hotel_id, scope);

CREATE TABLE IF NOT EXISTS growth_forecasts (
  id                 SERIAL PRIMARY KEY,
  neighbourhood      VARCHAR(120) NOT NULL,
  period             VARCHAR(20) NOT NULL,
  active_listings    INTEGER,
  average_price      NUMERIC(12,2),
  current_reviews    NUMERIC(12,2),
  predicted_reviews  NUMERIC(12,2) NOT NULL,
  predicted_growth   NUMERIC(8,4) NOT NULL,
  growth_label       VARCHAR(10) NOT NULL,
  recommendation     TEXT NOT NULL,
  rank               INTEGER NOT NULL,
  model_version      VARCHAR(60) NOT NULL,
  data_source        VARCHAR(30) NOT NULL,
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (neighbourhood, period)
);

CREATE TABLE IF NOT EXISTS favourites (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hotel_id    INTEGER NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, hotel_id)
);

-- Audit trail of ML predictions served to users (inputs, outputs, model version, time).
CREATE TABLE IF NOT EXISTS model_predictions (
  id             SERIAL PRIMARY KEY,
  model_name     VARCHAR(60) NOT NULL,
  model_version  VARCHAR(60),
  user_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  input          JSONB NOT NULL,
  output         JSONB NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS model_predictions_model_idx ON model_predictions (model_name, created_at DESC);
