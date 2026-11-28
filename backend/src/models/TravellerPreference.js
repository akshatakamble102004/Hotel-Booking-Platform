const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('traveller_preferences', {
  userId: { type: DataTypes.INTEGER, allowNull: false, unique: true },
  budgetMin: { type: DataTypes.DECIMAL(12, 2) },
  budgetMax: { type: DataTypes.DECIMAL(12, 2) },
  preferredArea: { type: DataTypes.STRING(120) },
  roomType: { type: DataTypes.STRING(60) },
  facilities: { type: DataTypes.JSONB, defaultValue: [] },
  aspectWeights: { type: DataTypes.JSONB, defaultValue: {} },
  interests: { type: DataTypes.JSONB, defaultValue: [] },
  travellers: { type: DataTypes.INTEGER },
  tripDuration: { type: DataTypes.INTEGER },
}, { timestamps: true, createdAt: false });
