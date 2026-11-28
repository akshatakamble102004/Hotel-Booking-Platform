const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('bookings', {
  userId: { type: DataTypes.INTEGER, allowNull: false },
  roomId: { type: DataTypes.INTEGER, allowNull: false },
  checkIn: { type: DataTypes.DATEONLY, allowNull: false },
  checkOut: { type: DataTypes.DATEONLY, allowNull: false },
  guests: { type: DataTypes.INTEGER, allowNull: false },
  nightlyPrice: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  totalPrice: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  status: { type: DataTypes.STRING(20), defaultValue: 'CONFIRMED' },
  channel: { type: DataTypes.STRING(30), defaultValue: 'Direct' },
  pricingDetails: { type: DataTypes.JSONB, defaultValue: {} },
  isDemo: { type: DataTypes.BOOLEAN, defaultValue: false },
  cancelledAt: { type: DataTypes.DATE },
  cancelledBy: { type: DataTypes.INTEGER },
  cancellationReason: { type: DataTypes.TEXT },
  completedAt: { type: DataTypes.DATE },
}, { timestamps: true, updatedAt: false });
