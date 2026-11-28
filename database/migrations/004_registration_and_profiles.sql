-- Email-first registration, email change with verification, and personal information.

-- 1. Verification codes can now belong to an email address before any account exists (REGISTER)
--    or to an existing user who is changing their address (EMAIL_CHANGE).
ALTER TABLE email_verifications ADD COLUMN IF NOT EXISTS purpose VARCHAR(20) NOT NULL DEFAULT 'REGISTER';
ALTER TABLE email_verifications ADD COLUMN IF NOT EXISTS email VARCHAR(255);
ALTER TABLE email_verifications ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
ALTER TABLE email_verifications ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE email_verifications DROP CONSTRAINT IF EXISTS email_verifications_user_id_key;
-- Codes from the previous account-first flow are short-lived one-time codes, not user data.
DELETE FROM email_verifications WHERE email IS NULL;
ALTER TABLE email_verifications ALTER COLUMN email SET NOT NULL;
ALTER TABLE email_verifications ALTER COLUMN purpose DROP DEFAULT;
CREATE UNIQUE INDEX IF NOT EXISTS email_verifications_register_uq
  ON email_verifications (LOWER(email)) WHERE purpose = 'REGISTER';
CREATE UNIQUE INDEX IF NOT EXISTS email_verifications_change_uq
  ON email_verifications (user_id) WHERE purpose = 'EMAIL_CHANGE';

-- 2. Personal information, kept apart from role data (traveller preferences, KYC, hotels).
CREATE TABLE IF NOT EXISTS user_profiles (
  user_id        INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name   VARCHAR(60),
  avatar_path    VARCHAR(120),
  date_of_birth  DATE,
  nationality    CHAR(2),
  gender         VARCHAR(20) CHECK (gender IN ('MALE', 'FEMALE', 'NON_BINARY', 'PREFER_NOT_TO_SAY', 'OTHER')),
  address_line1  VARCHAR(160),
  address_line2  VARCHAR(160),
  city           VARCHAR(80),
  state          VARCHAR(80),
  postal_code    VARCHAR(12),
  country        CHAR(2),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
