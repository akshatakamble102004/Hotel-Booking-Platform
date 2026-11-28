/* Outgoing email through Gmail SMTP (Nodemailer). Credentials come only from environment variables. */
const nodemailer = require('nodemailer');
const env = require('../config/env');
const AppError = require('../utils/AppError');

let transporter = null;
// In the automated test suite mail is rendered to JSON in memory instead of being sent.
const testOutbox = [];

// Last known state of the email service, shown to administrators (never contains credentials).
const status = { state: 'unknown', detail: null, checkedAt: null };
function setStatus(state, detail) { Object.assign(status, { state, detail, checkedAt: new Date().toISOString() }); }

/** Which required settings are missing (names only). */
function missingSettings() {
  if (env.isTest) return [];
  const missing = [];
  if (!env.smtp.user) missing.push('SMTP_USER');
  if (!env.smtp.pass) missing.push('SMTP_PASS');
  if (!env.mailFrom) missing.push('EMAIL_FROM');
  return missing;
}

function isConfigured() {
  return missingSettings().length === 0;
}

function getTransporter() {
  if (transporter) return transporter;
  transporter = env.isTest
    ? nodemailer.createTransport({ jsonTransport: true })
    : nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure, // false on 587: the connection is upgraded with STARTTLS
      requireTLS: !env.smtp.secure, // never send credentials over an unencrypted connection
      auth: { user: env.smtp.user, pass: env.smtp.pass },
      connectionTimeout: 15000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    });
  return transporter;
}

/** Maps an SMTP failure to a safe, specific message (no credentials, no message body). */
function classify(err) {
  const code = err && (err.code || '');
  const rc = err && err.responseCode;
  if (code === 'EAUTH' || rc === 535 || rc === 534) {
    return { state: 'auth_failed', status: 503, detail: 'Gmail rejected the login. Check SMTP_USER and use a 16-character Gmail App Password in SMTP_PASS (not the normal Gmail password).', user: 'Email service login failed on the server. Please contact the administrator.' };
  }
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNREFUSED', 'ENOTFOUND'].includes(code)) {
    return { state: 'connection_failed', status: 503, detail: `Could not connect to ${env.smtp.host}:${env.smtp.port} (${code}). Check the network/firewall and SMTP_HOST/SMTP_PORT.`, user: 'The email server could not be reached. Please try again in a few minutes.' };
  }
  if (code === 'EENVELOPE' || (rc >= 550 && rc <= 553)) {
    return { state: 'ok', status: 400, detail: 'Recipient rejected', user: 'This email address was rejected by the mail server. Please check it and try again.' };
  }
  return { state: 'send_failed', status: 502, detail: `SMTP error ${code || ''} ${rc || ''}`.trim(), user: 'We could not send the verification email. Please try again.' };
}

/**
 * Sends an email and resolves only once the SMTP server has accepted it for delivery.
 * Throws an AppError otherwise, so the API never reports success for an email that was not sent.
 */
async function send({ to, subject, text, html }) {
  const missing = missingSettings();
  if (missing.length) {
    setStatus('not_configured', `Missing in .env: ${missing.join(', ')}`);
    const err = AppError.unavailable('Email service is not configured on the server. Please contact the administrator.');
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }
  let info;
  try {
    info = await getTransporter().sendMail({ from: env.mailFrom || 'StayWise <test@localhost>', to, subject, text, html });
  } catch (err) {
    const c = classify(err);
    if (c.state !== 'ok') setStatus(c.state, c.detail);
    if (!env.isTest) console.error(`[mail] send failed: ${c.detail}`);
    const e = new AppError(c.status, c.user);
    e.code = c.state === 'ok' ? 'EMAIL_REJECTED' : 'EMAIL_SEND_FAILED';
    throw e;
  }
  // The server must have accepted the recipient; otherwise do not report success.
  if (!env.isTest && (!info.accepted || !info.accepted.length)) {
    const e = new AppError(400, 'This email address was rejected by the mail server. Please check it and try again.');
    e.code = 'EMAIL_REJECTED';
    throw e;
  }
  if (env.isTest) testOutbox.push({ to, subject, text });
  setStatus('ok', null);
  return info;
}

/** Logs in to the SMTP server without sending anything; updates the status shown to admins. */
async function verifyConnection() {
  if (env.isTest) return true;
  const missing = missingSettings();
  if (missing.length) { setStatus('not_configured', `Missing in .env: ${missing.join(', ')}`); return false; }
  try {
    await getTransporter().verify();
    setStatus('ok', null);
    return true;
  } catch (err) {
    const c = classify(err);
    setStatus(c.state, c.detail);
    return false;
  }
}

function getStatus() {
  return { ...status, host: env.smtp.host, port: env.smtp.port, from: env.mailFrom || null };
}

module.exports = { send, isConfigured, verifyConnection, getStatus, missingSettings, testOutbox };
