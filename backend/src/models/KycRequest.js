const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('kyc_requests', {
  managerId: { type: DataTypes.INTEGER, allowNull: false },
  fullName: { type: DataTypes.STRING(120), allowNull: false },
  phone: { type: DataTypes.STRING(30), allowNull: false },
  businessName: { type: DataTypes.STRING(160), allowNull: false },
  propertyAddress: { type: DataTypes.TEXT, allowNull: false },
  idDocument: { type: DataTypes.STRING(255), allowNull: false },
  idDocumentMime: { type: DataTypes.STRING(80), allowNull: false },
  propertyDocument: { type: DataTypes.STRING(255), allowNull: false },
  propertyDocumentMime: { type: DataTypes.STRING(80), allowNull: false },
  status: { type: DataTypes.STRING(20), defaultValue: 'PENDING' },
  reviewedBy: { type: DataTypes.INTEGER },
  reviewReason: { type: DataTypes.TEXT },
  reviewedAt: { type: DataTypes.DATE },
}, { timestamps: true, updatedAt: false });
