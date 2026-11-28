const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('green_scores', {
  hotelId: { type: DataTypes.INTEGER, allowNull: false, unique: true },
  score: { type: DataTypes.DECIMAL(5, 2), allowNull: false },
  componentValues: { type: DataTypes.JSONB, defaultValue: {} },
}, { timestamps: true, createdAt: false });
