const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const User = sequelize.define('users', {
  name: { type: DataTypes.STRING(120), allowNull: false },
  email: { type: DataTypes.STRING(255), allowNull: false },
  passwordHash: { type: DataTypes.STRING(255), allowNull: false },
  role: { type: DataTypes.STRING(20), allowNull: false },
  managerStatus: { type: DataTypes.STRING(20) },
  phone: { type: DataTypes.STRING(30) },
  isDemo: { type: DataTypes.BOOLEAN, defaultValue: false },
  isActive: { type: DataTypes.BOOLEAN, defaultValue: true },
  emailVerified: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  emailVerifiedAt: { type: DataTypes.DATE },
}, {
  timestamps: true,
  defaultScope: { attributes: { exclude: ['passwordHash'] } },
  scopes: { withPassword: { attributes: { include: ['passwordHash'] } } },
});

User.prototype.toSafeJSON = function toSafeJSON() {
  const { id, name, email, role, managerStatus, phone, isActive, emailVerified, createdAt } = this.get();
  return { id, name, email, role, managerStatus, phone, isActive, emailVerified, createdAt };
};

module.exports = User;
