/*
 * Development convenience for machines without PostgreSQL or Docker:
 * downloads/starts a real PostgreSQL server (via the embedded-postgres package)
 * and creates the app and test databases. Keep this terminal open while developing.
 */
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const port = Number(process.env.EMBEDDED_PG_PORT || 5432);
const password = process.env.EMBEDDED_PG_PASSWORD;
const user = process.env.POSTGRES_USER || 'hospitality';
const databaseDir = path.resolve(__dirname, '../.embedded-pg');

if (!password) {
  console.error('Set EMBEDDED_PG_PASSWORD in .env first.');
  process.exit(1);
}

(async () => {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const pg = new EmbeddedPostgres({ databaseDir, user, password, port, persistent: true });
  if (!fs.existsSync(path.join(databaseDir, 'PG_VERSION'))) await pg.initialise();
  await pg.start();
  for (const db of [process.env.POSTGRES_DB || 'hospitality', 'hospitality_test']) {
    try {
      await pg.createDatabase(db);
      console.log(`Created database ${db}`);
    } catch {
      // already exists
    }
  }
  console.log(`PostgreSQL running on localhost:${port} (user ${user}). Press Ctrl+C to stop.`);
  const stop = async () => { await pg.stop(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
})().catch((err) => {
  console.error('Embedded PostgreSQL failed:', err.message);
  process.exit(1);
});
