const { Sequelize, DataTypes } = require('sequelize');

// Sequelize parses DECIMAL to strings by default; prices/quantities in this app fit safely in a double.
DataTypes.postgres.DECIMAL.parse = (v) => (v === null ? null : parseFloat(v));
const env = require('./env');

// DECIMAL columns come back from pg as strings; parse NUMERIC (OID 1700) to JS numbers.
require('pg').types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
// Keep DATE columns as plain 'YYYY-MM-DD' strings (no timezone shifting).
require('pg').types.setTypeParser(1082, (v) => v);

const sequelize = new Sequelize(env.databaseUrl, {
  dialect: 'postgres',
  logging: false,
  pool: { max: 10, min: 0, idle: 10000 },
  define: { underscored: true, freezeTableName: true },
});

module.exports = sequelize;
