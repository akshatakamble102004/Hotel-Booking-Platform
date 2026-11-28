const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('room_calendar', {
  roomId: { type: DataTypes.INTEGER, allowNull: false },
  date: { type: DataTypes.DATEONLY, allowNull: false },
  unitsAvailable: { type: DataTypes.INTEGER, allowNull: false },
  price: { type: DataTypes.DECIMAL(12, 2) },
}, { timestamps: false });
