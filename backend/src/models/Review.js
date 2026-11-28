const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('reviews', {
  hotelId: { type: DataTypes.INTEGER, allowNull: false },
  userId: { type: DataTypes.INTEGER },
  rating: { type: DataTypes.SMALLINT, allowNull: false },
  title: { type: DataTypes.STRING(200), defaultValue: '' },
  text: { type: DataTypes.TEXT, allowNull: false },
  sentiment: { type: DataTypes.STRING(10) },
  sentimentConfidence: { type: DataTypes.DECIMAL(5, 4) },
  inconsistencyScore: { type: DataTypes.DECIMAL(5, 4) },
  flagged: { type: DataTypes.BOOLEAN, defaultValue: false },
  moderationStatus: { type: DataTypes.STRING(20), defaultValue: 'VISIBLE' },
  aspects: { type: DataTypes.JSONB, defaultValue: {} },
  analyzedAt: { type: DataTypes.DATE },
  isDemo: { type: DataTypes.BOOLEAN, defaultValue: false },
}, { timestamps: true, updatedAt: false });
