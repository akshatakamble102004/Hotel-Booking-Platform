const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('activity_log', {
  actorId: { type: DataTypes.INTEGER },
  action: { type: DataTypes.STRING(60), allowNull: false },
  entityType: { type: DataTypes.STRING(40) },
  entityId: { type: DataTypes.INTEGER },
  details: { type: DataTypes.JSONB, defaultValue: {} },
}, { timestamps: true, updatedAt: false });
