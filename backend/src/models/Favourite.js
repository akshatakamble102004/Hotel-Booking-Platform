const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('favourites', {
  userId: { type: DataTypes.INTEGER, primaryKey: true },
  hotelId: { type: DataTypes.INTEGER, primaryKey: true },
}, { timestamps: true, updatedAt: false });
