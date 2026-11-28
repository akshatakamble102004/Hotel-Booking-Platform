/*
 * Creates an administrator account (or resets the password of an existing administrator).
 * Admins cannot self-register through the website, so this is the supported way to add one.
 *
 *   ADMIN_PASSWORD='...' npm run admin:create -- --email you@example.com --name "Your Name"
 *
 * The password is read from the ADMIN_PASSWORD environment variable (never from the command line,
 * so it does not end up in shell history). Minimum 8 characters with a letter and a number.
 */
const bcrypt = require('bcryptjs');
const env = require('../src/config/env');
const { sequelize, User } = require('../src/models');

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

(async () => {
  const email = (arg('email') || '').trim().toLowerCase();
  const name = (arg('name') || 'Administrator').trim();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Pass a valid --email');
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error('Set ADMIN_PASSWORD (min 8 characters, with a letter and a number)');
  }
  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
  const existing = await User.findOne({ where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email) });
  if (existing && existing.role !== 'ADMIN') {
    throw new Error(`${email} is already a ${existing.role} account; use a different email for the administrator`);
  }
  if (existing) {
    await existing.update({ passwordHash, name, isActive: true, emailVerified: true });
    console.log(`Updated administrator ${email}`);
  } else {
    await User.create({ name, email, passwordHash, role: 'ADMIN', emailVerified: true, emailVerifiedAt: new Date() });
    console.log(`Created administrator ${email}`);
  }
  await sequelize.close();
})().catch(async (err) => {
  console.error(err.message);
  await sequelize.close();
  process.exit(1);
});
