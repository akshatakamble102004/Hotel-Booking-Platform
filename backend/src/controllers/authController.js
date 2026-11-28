const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const env = require('../config/env');
const { User, UserProfile, EmailVerification, sequelize } = require('../models');
const AppError = require('../utils/AppError');
const { signToken } = require('../middleware/auth');
const activity = require('../services/activityService');
const otp = require('../services/otpService');
const profiles = require('../services/profileService');

const ROLE_LABEL = { TRAVELLER: 'traveller', MANAGER: 'hotel manager', ADMIN: 'administrator' };
const REGISTRATION_TOKEN_MINUTES = 30;

const findByEmail = (email, scope, transaction) => (scope ? User.scope(scope) : User).findOne({
  where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email.toLowerCase()),
  transaction,
});

async function assertEmailAvailable(email) {
  const existing = await findByEmail(email);
  if (existing && existing.emailVerified) throw AppError.conflict('An account with this email already exists. Please log in.');
}

/*
 * Registration (travellers and managers; admins are created by seed/ops) happens in three steps:
 *   1. POST /auth/register/start    {email}            -> emails a 6-digit code (no account yet)
 *   2. POST /auth/register/verify   {email, otp}       -> returns a short-lived registration token
 *   3. POST /auth/register/complete token + details    -> creates the verified account
 * The verified email travels only inside the signed registration token, so it cannot be changed
 * between steps 2 and 3 without verifying again.
 */
async function registerStart(req, res) {
  const email = req.body.email.trim().toLowerCase();
  // Housekeeping: unfinished sign-up codes older than a day are removed.
  await EmailVerification.destroy({ where: { purpose: 'REGISTER', createdAt: { [Op.lt]: new Date(Date.now() - 24 * 3600 * 1000) } } });
  await assertEmailAvailable(email);
  const sent = await otp.sendCode({ purpose: 'REGISTER', email });
  res.status(201).json({ success: true, message: `We sent a 6-digit verification code to ${email}.`, data: sent });
}

async function registerResend(req, res) {
  const email = req.body.email.trim().toLowerCase();
  if (!(await otp.find({ purpose: 'REGISTER', email }))) throw AppError.badRequest('Please start registration again.');
  await assertEmailAvailable(email);
  const sent = await otp.sendCode({ purpose: 'REGISTER', email });
  res.json({ success: true, message: `A new code was sent to ${email}.`, data: sent });
}

async function registerVerify(req, res) {
  const email = req.body.email.trim().toLowerCase();
  const record = await otp.verifyCode({ purpose: 'REGISTER', email }, req.body.otp);
  const registrationToken = jwt.sign(
    { typ: 'registration', email: record.email, vid: record.id },
    env.jwtSecret,
    { expiresIn: `${REGISTRATION_TOKEN_MINUTES}m` },
  );
  res.json({
    success: true,
    message: 'Email verified. Complete your details to create your account.',
    data: { email: record.email, registrationToken, expiresInSeconds: REGISTRATION_TOKEN_MINUTES * 60 },
  });
}

/** Reads the registration token and the verified code record it points to (still unused). */
async function verifiedRegistration(token, transaction) {
  let payload;
  try {
    payload = jwt.verify(token || '', env.jwtSecret);
  } catch {
    payload = null;
  }
  const expired = AppError.badRequest('Your email verification has expired. Please verify your email again.');
  expired.code = 'REGISTRATION_EXPIRED';
  if (!payload || payload.typ !== 'registration') throw expired;
  const record = await EmailVerification.findOne({ where: { id: payload.vid, purpose: 'REGISTER' }, transaction, lock: transaction ? transaction.LOCK.UPDATE : undefined });
  if (!record || !record.verifiedAt || record.email !== payload.email) throw expired;
  return record;
}

async function registerComplete(req, res) {
  const { registrationToken, role, name, displayName, phone, password } = req.body;
  try {
    const user = await sequelize.transaction(async (transaction) => {
      const record = await verifiedRegistration(registrationToken, transaction);
      const existing = await findByEmail(record.email, null, transaction);
      if (existing && existing.emailVerified) throw AppError.conflict('An account with this email already exists. Please log in.');
      // An unverified account from the earlier account-first flow cannot log in and owns no data.
      if (existing) await existing.destroy({ transaction });

      const created = await User.create({
        name: name.trim(),
        email: record.email,
        passwordHash: await bcrypt.hash(password, env.bcryptRounds),
        role,
        phone: phone ? phone.trim() : null,
        managerStatus: role === 'MANAGER' ? 'PENDING' : null, // email verification is NOT KYC approval
        emailVerified: true,
        emailVerifiedAt: record.verifiedAt,
      }, { transaction });
      await UserProfile.create({
        userId: created.id,
        displayName: displayName && displayName.trim() ? displayName.trim() : null,
        avatarPath: req.file ? req.file.filename : null,
      }, { transaction });
      await record.destroy({ transaction }); // the verification can create one account only
      return created;
    });
    activity.log(user.id, 'USER_REGISTERED', 'user', user.id, { role });
    res.status(201).json({
      success: true,
      message: role === 'MANAGER'
        ? 'Account created. Log in to submit your KYC documents for administrator approval.'
        : 'Account created. You can now log in.',
      data: { email: user.email, role: user.role },
    });
  } catch (err) {
    if (req.file) profiles.removeAvatarFile(req.file.filename);
    throw err;
  }
}

/**
 * `role` (optional) is the portal chosen on the login screen. It is checked only after the password,
 * so it reveals nothing about unknown accounts, and it stops e.g. a traveller entering the admin portal.
 */
async function login(req, res) {
  const { email, password, role } = req.body;
  const user = await findByEmail(email, 'withPassword');
  // Same message for unknown email and wrong password (no account enumeration).
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw AppError.unauthorized('Invalid email or password');
  }
  if (!user.isActive) throw AppError.forbidden('This account has been suspended. Please contact the administrator.');
  if (role && role !== user.role) {
    throw AppError.forbidden(`This is a ${ROLE_LABEL[user.role]} account. Please choose the ${ROLE_LABEL[user.role]} login.`);
  }
  if (!user.emailVerified) {
    const err = AppError.forbidden('This email address was never verified. Please register again with it to verify your email.');
    err.code = 'EMAIL_NOT_VERIFIED';
    throw err;
  }
  res.json({ success: true, data: { token: signToken(user), user: await profiles.summary(user) } });
}

async function me(req, res) {
  res.json({ success: true, data: await profiles.summary(req.user) });
}

module.exports = { registerStart, registerResend, registerVerify, registerComplete, login, me };
