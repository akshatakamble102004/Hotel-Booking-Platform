const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('model_predictions', {
  modelName: { type: DataTypes.STRING(60), allowNull: false },
  modelVersion: { type: DataTypes.STRING(60) },
  userId: { type: DataTypes.INTEGER },
  input: { type: DataTypes.JSONB, allowNull: false },
  output: { type: DataTypes.JSONB, allowNull: false },
}, { timestamps: true, updatedAt: false });
