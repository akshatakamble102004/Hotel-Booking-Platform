const env = require('./config/env');
const app = require('./app');
const { sequelize } = require('./models');
const mail = require('./services/mailService');

async function start() {
  await sequelize.authenticate();
  app.listen(env.port, () => {
    console.log(`Smart Hospitality API listening on http://localhost:${env.port}/api (docs: /api/docs)`);
  });
  // Report email readiness (registration OTP) without printing any credentials.
  mail.verifyConnection().then((ok) => {
    const st = mail.getStatus();
    if (ok) console.log(`[mail] SMTP login OK (${st.host}:${st.port}) - verification emails will be sent from ${st.from}`);
    else console.warn(`[mail] Email NOT ready (${st.state}): ${st.detail}`);
  });
}

start().catch((err) => {
  console.error('Failed to start API:', err.message);
  process.exit(1);
});
