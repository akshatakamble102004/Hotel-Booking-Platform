const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
}

/** Verifies the Bearer JWT and loads the *current* user row (so role/KYC changes apply immediately). */
const authenticate = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw AppError.unauthorized();
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw AppError.unauthorized('Session expired or invalid. Please log in again.');
  }
  const user = await User.findByPk(payload.sub);
  if (!user) throw AppError.unauthorized('Account no longer exists');
  if (!user.isActive) throw AppError.unauthorized('This account has been suspended. Please contact the administrator.');
  if (!user.emailVerified) throw AppError.unauthorized('Please verify your email address before continuing.');
  req.user = user;
  next();
});

/** Role-based access control. */
function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(AppError.unauthorized());
    if (!roles.includes(req.user.role)) return next(AppError.forbidden());
    return next();
  };
}

/** Business rule: managers can use manager features only after admin KYC approval. */
function requireApprovedManager(req, res, next) {
  if (!req.user || req.user.role !== 'MANAGER') return next(AppError.forbidden());
  if (req.user.managerStatus !== 'APPROVED') {
    return next(new AppError(403, 'Your manager account is awaiting KYC approval by an administrator.'));
  }
  return next();
}

module.exports = { signToken, authenticate, authorize, requireApprovedManager };
