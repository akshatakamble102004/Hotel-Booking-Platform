const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { User, sequelize } = require('../models');
const AppError = require('../utils/AppError');
const { signToken } = require('../middleware/auth');
const activity = require('../services/activityService');

const ROLE_LABEL = { TRAVELLER: 'traveller', MANAGER: 'hotel manager', ADMIN: 'administrator' };

// Public self-registration is limited to travellers and managers; admins are created by seed/ops.
async function register(req, res) {
  const { name, email, password, role, phone } = req.body;
  const existing = await User.findOne({ where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email.toLowerCase()) });
  if (existing) throw AppError.conflict('An account with this email already exists');
  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
  const user = await User.create({
    name,
    email: email.toLowerCase(),
    passwordHash,
    role,
    phone: phone || null,
    managerStatus: role === 'MANAGER' ? 'PENDING' : null,
  });
  activity.log(user.id, 'USER_REGISTERED', 'user', user.id, { role });
  res.status(201).json({ success: true, data: { token: signToken(user), user: user.toSafeJSON() } });
}

/**
 * `role` (optional) is the portal chosen on the login screen. It is checked only after the password,
 * so it reveals nothing about unknown accounts, and it stops e.g. a traveller entering the admin portal.
 */
async function login(req, res) {
  const { email, password, role } = req.body;
  const user = await User.scope('withPassword').findOne({
    where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email.toLowerCase()),
  });
  // Same message for unknown email and wrong password (no account enumeration).
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw AppError.unauthorized('Invalid email or password');
  }
  if (!user.isActive) throw AppError.forbidden('This account has been suspended. Please contact the administrator.');
  if (role && role !== user.role) {
    throw AppError.forbidden(`This is a ${ROLE_LABEL[user.role]} account. Please choose the ${ROLE_LABEL[user.role]} login.`);
  }
  res.json({ success: true, data: { token: signToken(user), user: user.toSafeJSON() } });
}

async function me(req, res) {
  res.json({ success: true, data: req.user.toSafeJSON() });
}

module.exports = { register, login, me };
