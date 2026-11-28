const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('inventory_items', {
  hotelId: { type: DataTypes.INTEGER, allowNull: false },
  scope: { type: DataTypes.STRING(20), allowNull: false },
  name: { type: DataTypes.STRING(160), allowNull: false },
  category: { type: DataTypes.STRING(60), defaultValue: 'General' },
  quantity: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  unit: { type: DataTypes.STRING(30), allowNull: false },
  reorderLevel: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  expiryDate: { type: DataTypes.DATEONLY },
}, { timestamps: true });
