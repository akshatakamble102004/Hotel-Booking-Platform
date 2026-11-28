const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('aspect_scores', {
  hotelId: { type: DataTypes.INTEGER, allowNull: false },
  aspect: { type: DataTypes.STRING(40), allowNull: false },
  score: { type: DataTypes.DECIMAL(3, 2), allowNull: false },
  numberOfSentences: { type: DataTypes.INTEGER, defaultValue: 0 },
}, { timestamps: true, createdAt: false });
