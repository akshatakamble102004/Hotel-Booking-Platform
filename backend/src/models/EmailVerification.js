const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

/**
 * A one-time email verification code. Only an HMAC hash of the code is stored.
 * purpose REGISTER     -> keyed by email, before the account exists (userId is null)
 * purpose EMAIL_CHANGE -> keyed by userId; `email` is the NEW address being verified
 */
module.exports = sequelize.define('email_verifications', {
  purpose: { type: DataTypes.STRING(20), allowNull: false },
  email: { type: DataTypes.STRING(255), allowNull: false },
  userId: { type: DataTypes.INTEGER },
  otpHash: { type: DataTypes.CHAR(64), allowNull: false },
  expiresAt: { type: DataTypes.DATE, allowNull: false },
  attempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  lastSentAt: { type: DataTypes.DATE, allowNull: false },
  sendCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
  sendWindowStart: { type: DataTypes.DATE, allowNull: false },
  verifiedAt: { type: DataTypes.DATE },
}, { timestamps: true, updatedAt: false });
