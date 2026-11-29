const path = require('path');
const dotenv = require('dotenv');

// One .env at the monorepo root is shared by all services; backend/.env may override it.
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isTest = nodeEnv === 'test';

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable ${name}. Copy .env.example to .env and fill it in.`);
  }
  return value;
}

function int(name, fallback) {
  const n = parseInt(process.env[name], 10);
  return Number.isFinite(n) ? n : fallback;
}

const backendRoot = path.resolve(__dirname, '../..');
// Tests write uploads to a temporary folder so they never mix with real KYC documents.
const storageDir = isTest
  ? path.join(require('os').tmpdir(), 'shms-test-storage')
  : path.resolve(backendRoot, process.env.STORAGE_DIR || './storage');

const env = {
  nodeEnv,
  isTest,
  isProduction: nodeEnv === 'production',
  port: int('PORT', 4000),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  databaseUrl: isTest ? required('DATABASE_URL_TEST') : required('DATABASE_URL'),
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  quoteSecret: required('QUOTE_SECRET'),
  quoteTtlMinutes: int('QUOTE_TTL_MINUTES', 15),
  bcryptRounds: isTest ? 4 : int('BCRYPT_ROUNDS', 12),
  currencyCode: process.env.CURRENCY_CODE || 'INR',
  // D1 models were trained on EUR prices; platform prices are converted with this rate before prediction.
  eurPerCurrencyUnit: parseFloat(process.env.EUR_PER_CURRENCY_UNIT) || 0.0105,
  mlServiceUrl: (process.env.ML_SERVICE_URL || 'http://localhost:8000').replace(/\/$/, ''),
  mlTimeoutMs: int('ML_TIMEOUT_MS', 8000),
  storageDir,
  kycDir: path.join(storageDir, 'kyc'),
  publicUploadDir: path.join(storageDir, 'public'),
  maxUploadBytes: int('MAX_UPLOAD_MB', 5) * 1024 * 1024,
  expiryAlertDays: int('EXPIRY_ALERT_DAYS', 14),
  enableExternalApis: process.env.ENABLE_EXTERNAL_APIS === 'true',
  // Live OpenStreetMap nearby places. Separate from the other external APIs so each can be switched on alone.
  enableOsmPlaces: (process.env.ENABLE_OSM_PLACES || process.env.ENABLE_EXTERNAL_APIS) === 'true',
  overpassUrl: process.env.OPENSTREETMAP_URL || 'https://overpass-api.de/api/interpreter',
  weatherUrl: process.env.WEATHER_API_URL || 'https://api.open-meteo.com/v1/forecast',
  holidayUrl: process.env.HOLIDAY_API_URL || 'https://date.nager.at/api/v3/PublicHolidays',
  holidayCountry: process.env.HOLIDAY_COUNTRY_CODE || 'TH',
  // Email (Gmail SMTP via Nodemailer) — used to send registration OTP codes.
  smtp: {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    // Gmail: 587 + STARTTLS (SMTP_SECURE=false) or 465 + implicit TLS (SMTP_SECURE=true).
    port: int('SMTP_PORT', 587),
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : int('SMTP_PORT', 587) === 465,
    user: (process.env.SMTP_USER || '').trim(),
    // Gmail App Passwords are shown with spaces ("abcd efgh ijkl mnop"); spaces are not part of the password.
    pass: (process.env.SMTP_PASS || '').replace(/\s+/g, ''),
  },
  // Sender address; EMAIL_FROM and MAIL_FROM are both accepted. Defaults to SMTP_USER.
  mailFrom: (process.env.EMAIL_FROM || process.env.MAIL_FROM || '').trim()
    || (process.env.SMTP_USER ? `StayWise <${process.env.SMTP_USER.trim()}>` : ''),
  // OTP codes are stored as HMAC-SHA256(OTP_SECRET, code). Falls back to JWT_SECRET only if not set.
  otpSecret: process.env.OTP_SECRET || required('JWT_SECRET'),
  otpTtlMinutes: int('OTP_TTL_MINUTES', 5),
  otpMaxAttempts: int('OTP_MAX_ATTEMPTS', 5),
  otpResendCooldownSeconds: int('OTP_RESEND_COOLDOWN_SECONDS', 60),
  otpMaxSendsPerHour: int('OTP_MAX_SENDS_PER_HOUR', 5),
  migrationsDir:path.resolve(backendRoot, '../database/migrations'),
  seedDir: path.resolve(backendRoot, '../database/seed'),
};

module.exports = env;
