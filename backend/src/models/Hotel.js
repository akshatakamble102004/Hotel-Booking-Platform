const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('hotels', {
  managerId: { type: DataTypes.INTEGER, allowNull: false },
  name: { type: DataTypes.STRING(160), allowNull: false },
  description: { type: DataTypes.TEXT, defaultValue: '' },
  address: { type: DataTypes.TEXT, defaultValue: '' },
  city: { type: DataTypes.STRING(120), defaultValue: '' },
  latitude: { type: DataTypes.DOUBLE, allowNull: false },
  longitude: { type: DataTypes.DOUBLE, allowNull: false },
  neighbourhood: { type: DataTypes.STRING(120), defaultValue: '' },
  starRating: { type: DataTypes.SMALLINT },
  amenities: { type: DataTypes.JSONB, defaultValue: [] },
  greenInformation: { type: DataTypes.JSONB, defaultValue: {} },
  imageUrl: { type: DataTypes.STRING(500) },
  panoramaUrl: { type: DataTypes.STRING(500) },
  checkInTime: { type: DataTypes.STRING(5), defaultValue: '14:00' },
  checkOutTime: { type: DataTypes.STRING(5), defaultValue: '12:00' },
  freeCancellationHours: { type: DataTypes.INTEGER, defaultValue: 48 },
  isDemo: { type: DataTypes.BOOLEAN, defaultValue: false },
  isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
}, { timestamps: true });
