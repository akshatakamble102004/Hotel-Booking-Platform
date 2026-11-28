const env = require('./config/env');
const app = require('./app');
const { sequelize } = require('./models');

async function start() {
  await sequelize.authenticate();
  app.listen(env.port, () => {
    console.log(`Smart Hospitality API listening on http://localhost:${env.port}/api (docs: /api/docs)`);
  });
}

start().catch((err) => {
  console.error('Failed to start API:', err.message);
  process.exit(1);
});
