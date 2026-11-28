/* Applies database/migrations/*.sql in order, once each. `--reset` drops everything first (dev only). */
const fs = require('fs');
const path = require('path');
const env = require('../config/env');
const { sequelize } = require('../models');

async function migrate({ reset = false, quiet = false } = {}) {
  if (reset) {
    if (env.isProduction) throw new Error('Refusing to reset the database in production');
    await sequelize.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    if (!quiet) console.log('Database reset.');
  }
  await sequelize.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    filename VARCHAR(255) PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  const [rows] = await sequelize.query('SELECT filename FROM schema_migrations');
  const applied = new Set(rows.map((r) => r.filename));
  const files = fs.readdirSync(env.migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(env.migrationsDir, file), 'utf8');
    await sequelize.transaction(async (t) => {
      await sequelize.query(sql, { transaction: t });
      await sequelize.query('INSERT INTO schema_migrations (filename) VALUES (:file)', { replacements: { file }, transaction: t });
    });
    if (!quiet) console.log(`Applied migration ${file}`);
  }
  if (!quiet) console.log('Migrations up to date.');
}

if (require.main === module) {
  migrate({ reset: process.argv.includes('--reset') })
    .then(() => sequelize.close())
    .catch((err) => { console.error(err.message); process.exit(1); });
}

module.exports = migrate;
