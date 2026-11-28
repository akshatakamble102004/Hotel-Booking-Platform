const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('growth_forecasts', {
  neighbourhood: { type: DataTypes.STRING(120), allowNull: false },
  period: { type: DataTypes.STRING(20), allowNull: false },
  activeListings: { type: DataTypes.INTEGER },
  averagePrice: { type: DataTypes.DECIMAL(12, 2) },
  currentReviews: { type: DataTypes.DECIMAL(12, 2) },
  predictedReviews: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  predictedGrowth: { type: DataTypes.DECIMAL(8, 4), allowNull: false },
  growthLabel: { type: DataTypes.STRING(10), allowNull: false },
  recommendation: { type: DataTypes.TEXT, allowNull: false },
  rank: { type: DataTypes.INTEGER, allowNull: false },
  modelVersion: { type: DataTypes.STRING(60), allowNull: false },
  dataSource: { type: DataTypes.STRING(30), allowNull: false },
}, { timestamps: true, createdAt: false });
