/* Recreates the schema in the TEST database (DATABASE_URL_TEST) before the suite runs. */
module.exports = async () => {
  process.env.NODE_ENV = 'test';
  const migrate = require('../src/db/migrate');
  const { sequelize } = require('../src/models');
  await migrate({ reset: true, quiet: true });
  await sequelize.close();
};
