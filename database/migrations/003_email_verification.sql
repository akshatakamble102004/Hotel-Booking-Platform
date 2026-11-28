-- Email verification (OTP) for self-registered travellers and managers.

-- Accounts that existed before email verification was introduced keep working: the column is added
-- with DEFAULT TRUE (so every existing row is marked verified), then the default switches to FALSE
-- so that new self-registrations must verify their email before they can log in.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
ALTER TABLE users ALTER COLUMN email_verified SET DEFAULT FALSE;

-- One active one-time code per user. Only an HMAC-SHA256 hash of the code is stored.
CREATE TABLE IF NOT EXISTS email_verifications (
  id                SERIAL PRIMARY KEY,
  user_id           INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  otp_hash          CHAR(64) NOT NULL,
  expires_at        TIMESTAMPTZ NOT NULL,
  attempts          INTEGER NOT NULL DEFAULT 0,
  last_sent_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  send_count        INTEGER NOT NULL DEFAULT 1,
  send_window_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
