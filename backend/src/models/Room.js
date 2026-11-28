const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('rooms', {
  hotelId: { type: DataTypes.INTEGER, allowNull: false },
  roomType: { type: DataTypes.STRING(60), allowNull: false },
  description: { type: DataTypes.TEXT, defaultValue: '' },
  capacity: { type: DataTypes.INTEGER, allowNull: false },
  basePrice: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  totalUnits: { type: DataTypes.INTEGER, allowNull: false },
  amenities: { type: DataTypes.JSONB, defaultValue: [] },
  panoramaUrl: { type: DataTypes.STRING(500) },
}, { timestamps: true });
