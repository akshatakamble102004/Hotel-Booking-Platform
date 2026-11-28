const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

/** Personal information of a traveller or manager (separate from role data such as KYC or hotels). */
module.exports = sequelize.define('user_profiles', {
  userId: { type: DataTypes.INTEGER, primaryKey: true },
  displayName: { type: DataTypes.STRING(60) },
  avatarPath: { type: DataTypes.STRING(120) },
  dateOfBirth: { type: DataTypes.DATEONLY },
  nationality: { type: DataTypes.CHAR(2) },
  gender: { type: DataTypes.STRING(20) },
  addressLine1: { type: DataTypes.STRING(160) },
  addressLine2: { type: DataTypes.STRING(160) },
  city: { type: DataTypes.STRING(80) },
  state: { type: DataTypes.STRING(80) },
  postalCode: { type: DataTypes.STRING(12) },
  country: { type: DataTypes.CHAR(2) },
}, { timestamps: true });
