const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('booking_nights', {
  bookingId: { type: DataTypes.INTEGER, allowNull: false },
  date: { type: DataTypes.DATEONLY, allowNull: false },
  price: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
  multiplier: { type: DataTypes.DECIMAL(4, 2), allowNull: false },
}, { timestamps: false });
