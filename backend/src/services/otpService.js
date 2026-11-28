/*
 * One-time email codes, used for
 *   REGISTER     — prove ownership of an email before the account is created (keyed by email)
 *   EMAIL_CHANGE — prove ownership of a NEW email for an existing account (keyed by user)
 * Rules: 6-digit CSPRNG code stored only as HMAC-SHA256(OTP_SECRET, purpose:email:code); expires after
 * OTP_TTL_MINUTES; OTP_MAX_ATTEMPTS wrong guesses per code; resend cooldown and an hourly send cap;
 * a new code replaces the previous one; the code is never returned by the API or written to logs.
 */
const crypto = require('crypto');
const env = require('../config/env');
const { EmailVerification } = require('../models');
const AppError = require('../utils/AppError');
const mail = require('./mailService');

const HOUR_MS = 60 * 60 * 1000;
const PURPOSES = ['REGISTER', 'EMAIL_CHANGE'];

function hashCode(purpose, email, code) {
  return crypto.createHmac('sha256', env.otpSecret).update(`${purpose}:${email.toLowerCase()}:${code}`).digest('hex');
}

function tooMany(message, retryAfterSeconds) {
  const err = new AppError(429, message);
  err.code = 'OTP_RATE_LIMITED';
  if (retryAfterSeconds) err.extra = { retryAfterSeconds };
  return err;
}

const escapeHtml = (s) => String(s).replace(/[<>&"]/g, '');

function emailContent(purpose, code) {
  const minutes = env.otpTtlMinutes;
  const action = purpose === 'REGISTER'
    ? 'verify your email address and continue creating your StayWise account'
    : 'confirm this as the new email address for your StayWise account';
  const ignore = purpose === 'REGISTER'
    ? 'If you did not start a StayWise registration, you can ignore this email.'
    : 'If you did not ask to change your StayWise email address, you can ignore this email; nothing will change.';
  const text = `Your StayWise verification code is: ${code}\n\nUse it to ${action}. The code expires in ${minutes} minutes.\n\n${ignore}\n`;
  const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:auto;color:#1e293b">
  <div style="background:#0f172a;color:#f8f7f4;padding:18px 24px;border-radius:12px 12px 0 0;border-bottom:3px solid #c9a96e;font-weight:700;font-size:18px">StayWise</div>
  <div style="background:#ffffff;border:1px solid #e2e8f0;border-top:none;padding:24px;border-radius:0 0 12px 12px">
    <p>Use this code to ${escapeHtml(action)}:</p>
    <p style="font-size:32px;font-weight:800;letter-spacing:8px;color:#0f172a;background:#f8f7f4;border:1px solid #e2e8f0;border-radius:10px;padding:14px;text-align:center">${code}</p>
    <p style="color:#64748b;font-size:14px">The code expires in ${minutes} minutes. ${escapeHtml(ignore)}</p>
  </div></div>`;
  return { subject: `${code} is your StayWise verification code`, text, html };
}

/** Where a code lives: REGISTER by email, EMAIL_CHANGE by user. */
function keyFor({ purpose, email, userId }) {
  if (!PURPOSES.includes(purpose)) throw new Error(`unknown OTP purpose ${purpose}`);
  return purpose === 'REGISTER' ? { purpose, email: email.toLowerCase() } : { purpose, userId };
}

function find(key) { return EmailVerification.findOne({ where: keyFor(key) }); }

/** Seconds until another code may be sent (0 = now). */
function cooldownRemaining(record, now = Date.now()) {
  if (!record) return 0;
  const wait = new Date(record.lastSentAt).getTime() + env.otpResendCooldownSeconds * 1000 - now;
  return wait > 0 ? Math.ceil(wait / 1000) : 0;
}

/**
 * Emails a new code (replacing any previous one for the same key). The record is saved only after the
 * SMTP server accepted the email, so a failed send never leaves a code the user could not have received.
 * For EMAIL_CHANGE, sending to a different new address replaces the pending change.
 */
async function sendCode({ purpose, email, userId = null }) {
  const address = email.toLowerCase();
  const now = Date.now();
  const record = await find({ purpose, email: address, userId });

  let sendCount = 1;
  let sendWindowStart = new Date(now);
  if (record) {
    const wait = cooldownRemaining(record, now);
    if (wait > 0) throw tooMany(`Please wait ${wait} seconds before requesting a new code.`, wait);
    const windowStart = new Date(record.sendWindowStart).getTime();
    if (now - windowStart < HOUR_MS) {
      if (record.sendCount >= env.otpMaxSendsPerHour) {
        throw tooMany('Too many verification emails requested. Please try again later.', Math.ceil((windowStart + HOUR_MS - now) / 1000));
      }
      sendCount = record.sendCount + 1;
      sendWindowStart = record.sendWindowStart;
    }
  }

  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await mail.send({ to: address, ...emailContent(purpose, code) });

  const values = {
    purpose,
    email: address,
    userId,
    otpHash: hashCode(purpose, address, code),
    expiresAt: new Date(now + env.otpTtlMinutes * 60 * 1000),
    attempts: 0,
    lastSentAt: new Date(now),
    sendCount,
    sendWindowStart,
    verifiedAt: null,
  };
  if (record) await record.update(values); else await EmailVerification.create(values);
  return { email: address, expiresInSeconds: env.otpTtlMinutes * 60, resendInSeconds: env.otpResendCooldownSeconds };
}

/**
 * Checks a submitted code and returns the verification record with `verifiedAt` set.
 * The caller decides what verification unlocks (and deletes the record when it is used).
 */
async function verifyCode({ purpose, email, userId = null }, code) {
  const record = await find({ purpose, email, userId });
  // The code is always checked, even if this record was verified before (a double submit must still
  // present the right code; a verified record never acts as a bypass).
  if (!record) throw AppError.badRequest('No active verification code. Please request a new code.');
  if (new Date(record.expiresAt).getTime() <= Date.now()) {
    throw AppError.badRequest('This code has expired. Please request a new code.');
  }
  if (record.attempts >= env.otpMaxAttempts) throw tooMany('Too many incorrect attempts. Please request a new code.');

  const expected = Buffer.from(record.otpHash, 'hex');
  const actual = Buffer.from(hashCode(purpose, record.email, String(code)), 'hex');
  if (!crypto.timingSafeEqual(expected, actual)) {
    // Atomic increment in the database, then read the stored value (safe under concurrent guesses).
    await record.increment('attempts');
    await record.reload();
    const left = env.otpMaxAttempts - record.attempts;
    if (left <= 0) throw tooMany('Too many incorrect attempts. Please request a new code.');
    throw AppError.badRequest(`Incorrect code. ${left} attempt${left === 1 ? '' : 's'} left.`);
  }
  if (!record.verifiedAt) await record.update({ verifiedAt: new Date() });
  return record;
}

module.exports = { sendCode, verifyCode, find, cooldownRemaining, hashCode };
