const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('poi_cache', {
  category: { type: DataTypes.STRING(40), allowNull: false },
  name: { type: DataTypes.STRING(200), allowNull: false },
  latitude: { type: DataTypes.DOUBLE, allowNull: false },
  longitude: { type: DataTypes.DOUBLE, allowNull: false },
  metadata: { type: DataTypes.JSONB, defaultValue: {} },
  source: { type: DataTypes.STRING(20), defaultValue: 'demo' },
  externalId: { type: DataTypes.STRING(60), unique: true },
  fetchedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
}, { timestamps: false });
