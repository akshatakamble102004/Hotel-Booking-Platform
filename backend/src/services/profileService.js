/*
 * Personal information for the signed-in user (traveller or manager).
 * Every function works on the authenticated user only — there is no user id parameter, so one user
 * can never read or change another user's personal data.
 */
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { User, UserProfile, EmailVerification, sequelize } = require('../models');
const AppError = require('../utils/AppError');
const otp = require('./otpService');
const mail = require('./mailService');
const activity = require('./activityService');
const { avatarDir } = require('../middleware/upload');

const AVATAR_PREFIX = '/uploads/avatars/';
const avatarUrl = (p) => (p ? `${AVATAR_PREFIX}${p}` : null);

function removeAvatarFile(fileName) {
  if (!fileName || fileName.includes('/') || fileName.includes('\\')) return;
  fs.rm(path.join(avatarDir, fileName), { force: true }, () => {});
}

async function profileOf(userId, transaction) {
  const [profile] = await UserProfile.findOrCreate({ where: { userId }, defaults: { userId }, transaction });
  return profile;
}

/** Small identity block used by the navigation (name, display name, photo). */
async function summary(user) {
  const profile = await UserProfile.findByPk(user.id);
  return {
    ...user.toSafeJSON(),
    displayName: profile ? profile.displayName : null,
    avatarUrl: profile ? avatarUrl(profile.avatarPath) : null,
  };
}

async function getPersonalInfo(user) {
  const profile = await profileOf(user.id);
  const pending = await EmailVerification.findOne({ where: { purpose: 'EMAIL_CHANGE', userId: user.id } });
  const p = profile.get();
  return {
    name: user.name,
    displayName: p.displayName,
    email: user.email,
    emailVerified: user.emailVerified,
    pendingEmail: pending && new Date(pending.expiresAt).getTime() > Date.now() ? pending.email : null,
    phone: user.phone,
    dateOfBirth: p.dateOfBirth,
    nationality: p.nationality,
    gender: p.gender,
    address: {
      line1: p.addressLine1, line2: p.addressLine2, city: p.city, state: p.state, postalCode: p.postalCode, country: p.country,
    },
    avatarUrl: avatarUrl(p.avatarPath),
    role: user.role,
    managerStatus: user.managerStatus,
  };
}

const blankToNull = (v) => (v === undefined ? undefined : (v === null || String(v).trim() === '' ? null : String(v).trim()));

/** Applies only the fields present in the request (validated by routes/validators.js). */
async function updatePersonalInfo(user, body) {
  const userChanges = {};
  if (body.name !== undefined) userChanges.name = body.name.trim();
  if (body.phone !== undefined) {
    const phone = blankToNull(body.phone);
    if (!phone && user.role === 'MANAGER') throw AppError.badRequest('Managers must keep a phone number on file.');
    userChanges.phone = phone;
  }

  const profileChanges = {};
  if (body.displayName !== undefined) profileChanges.displayName = blankToNull(body.displayName);
  if (body.dateOfBirth !== undefined) profileChanges.dateOfBirth = blankToNull(body.dateOfBirth);
  if (body.nationality !== undefined) profileChanges.nationality = blankToNull(body.nationality);
  if (body.gender !== undefined) profileChanges.gender = blankToNull(body.gender);
  if (body.address !== undefined) {
    const a = body.address || {};
    Object.assign(profileChanges, {
      addressLine1: blankToNull(a.line1) || null,
      addressLine2: blankToNull(a.line2) || null,
      city: blankToNull(a.city) || null,
      state: blankToNull(a.state) || null,
      postalCode: blankToNull(a.postalCode) || null,
      country: blankToNull(a.country) || null,
    });
  }

  await sequelize.transaction(async (transaction) => {
    if (Object.keys(userChanges).length) await User.update(userChanges, { where: { id: user.id }, transaction });
    if (Object.keys(profileChanges).length) {
      const profile = await profileOf(user.id, transaction);
      await profile.update(profileChanges, { transaction });
    }
  });
  activity.log(user.id, 'PROFILE_UPDATED', 'user', user.id, { fields: [...Object.keys(userChanges), ...Object.keys(profileChanges)] });
  await user.reload();
  return getPersonalInfo(user);
}

async function setAvatar(user, file) {
  if (!file) throw AppError.badRequest('Choose a JPG, PNG or WebP image');
  const profile = await profileOf(user.id);
  const old = profile.avatarPath;
  await profile.update({ avatarPath: file.filename });
  removeAvatarFile(old);
  return { avatarUrl: avatarUrl(file.filename) };
}

async function removeAvatar(user) {
  const profile = await profileOf(user.id);
  const old = profile.avatarPath;
  await profile.update({ avatarPath: null });
  removeAvatarFile(old);
  return { avatarUrl: null };
}

async function checkPassword(user, password) {
  const withHash = await User.scope('withPassword').findByPk(user.id);
  if (!password || !(await bcrypt.compare(password, withHash.passwordHash))) {
    throw AppError.badRequest('Your current password is incorrect.');
  }
  return withHash;
}

async function changePassword(user, currentPassword, newPassword) {
  const withHash = await checkPassword(user, currentPassword);
  if (await bcrypt.compare(newPassword, withHash.passwordHash)) {
    throw AppError.badRequest('Choose a new password that is different from the current one.');
  }
  await withHash.update({ passwordHash: await bcrypt.hash(newPassword, env.bcryptRounds) });
  activity.log(user.id, 'PASSWORD_CHANGED', 'user', user.id, {});
}

const emailTaken = (email, transaction) => User.count({
  where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email.toLowerCase()), transaction,
});

/** Step 1 of an email change: confirm the password, then email a code to the NEW address. */
async function startEmailChange(user, newEmail, currentPassword) {
  await checkPassword(user, currentPassword);
  const email = newEmail.trim().toLowerCase();
  if (email === user.email.toLowerCase()) throw AppError.badRequest('This is already your email address.');
  if (await emailTaken(email)) throw AppError.conflict('Another account already uses this email address.');
  // A different new address replaces the pending change (and its cooldown) entirely.
  const pending = await otp.find({ purpose: 'EMAIL_CHANGE', userId: user.id });
  if (pending && pending.email !== email) await pending.destroy();
  return otp.sendCode({ purpose: 'EMAIL_CHANGE', email, userId: user.id });
}

async function resendEmailChange(user) {
  const pending = await otp.find({ purpose: 'EMAIL_CHANGE', userId: user.id });
  if (!pending) throw AppError.badRequest('There is no email change in progress.');
  return otp.sendCode({ purpose: 'EMAIL_CHANGE', email: pending.email, userId: user.id });
}

/** Step 2: the code proves ownership of the new address; only now is the account email changed. */
async function verifyEmailChange(user, code) {
  const record = await otp.verifyCode({ purpose: 'EMAIL_CHANGE', userId: user.id }, code);
  const oldEmail = user.email;
  await sequelize.transaction(async (transaction) => {
    if (await emailTaken(record.email, transaction)) throw AppError.conflict('Another account already uses this email address.');
    await User.update({ email: record.email, emailVerified: true, emailVerifiedAt: new Date() }, { where: { id: user.id }, transaction });
    await record.destroy({ transaction });
  });
  activity.log(user.id, 'EMAIL_CHANGED', 'user', user.id, {});
  // Courtesy notice to the previous address (best effort; the change is already complete).
  mail.send({
    to: oldEmail,
    subject: 'Your StayWise email address was changed',
    text: `The email address for your StayWise account was changed to ${record.email}. If you did not make this change, contact the administrator immediately.`,
  }).catch(() => {});
  await user.reload();
  return getPersonalInfo(user);
}

async function cancelEmailChange(user) {
  await EmailVerification.destroy({ where: { purpose: 'EMAIL_CHANGE', userId: user.id } });
}

module.exports = {
  summary, getPersonalInfo, updatePersonalInfo, setAvatar, removeAvatar, changePassword,
  startEmailChange, resendEmailChange, verifyEmailChange, cancelEmailChange, avatarUrl, profileOf, removeAvatarFile,
};
