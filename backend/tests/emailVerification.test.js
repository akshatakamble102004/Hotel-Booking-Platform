const fs = require('fs');
const os = require('os');
const path = require('path');
const { api, resetDb, sequelize, lastCodeFor, createUser } = require('./helpers');
const { User, EmailVerification, UserProfile } = require('../src/models');
const mail = require('../src/services/mailService');

beforeAll(resetDb);
afterAll(() => sequelize.close());

const start = (email) => api().post('/api/auth/register/start').send({ email });
const verify = (email, otp) => api().post('/api/auth/register/verify').send({ email, otp });
const resend = (email) => api().post('/api/auth/register/resend').send({ email });
const complete = (body) => api().post('/api/auth/register/complete').send(body);
const login = (email, password = 'Secret123') => api().post('/api/auth/login').send({ email, password });
const wrongCode = (code) => String((Number(code) + 1) % 1000000).padStart(6, '0');
const details = (registrationToken, extra = {}) => ({ registrationToken, name: 'Asha Patil', password: 'Secret123', confirmPassword: 'Secret123', role: 'TRAVELLER', ...extra });

describe('email-first registration', () => {
  let token;

  test('step 1 emails a 6-digit code; no account is created and the code is never returned', async () => {
    const res = await start('Asha@Test.local');
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ email: 'asha@test.local', expiresInSeconds: 300, resendInSeconds: 60 });
    const code = lastCodeFor('asha@test.local');
    expect(code).toMatch(/^\d{6}$/);
    expect(JSON.stringify(res.body)).not.toContain(code);
    expect(await User.count({ where: { email: 'asha@test.local' } })).toBe(0);
    const rec = await EmailVerification.findOne({ where: { purpose: 'REGISTER', email: 'asha@test.local' } });
    expect(rec.otpHash).toHaveLength(64);
    expect(rec.verifiedAt).toBeNull();
  });

  test('step 3 is refused without a verified email', async () => {
    expect((await complete(details('not-a-token'))).status).toBe(400);
  });

  test('wrong code is counted; correct code returns a registration token (still no account)', async () => {
    const code = lastCodeFor('asha@test.local');
    const bad = await verify('asha@test.local', wrongCode(code));
    expect(bad.status).toBe(400);
    expect(bad.body.message).toMatch(/Incorrect code\. 4 attempts left/);

    const ok = await verify('asha@test.local', code);
    expect(ok.status).toBe(200);
    token = ok.body.data.registrationToken;
    expect(token).toBeTruthy();
    expect(await User.count({ where: { email: 'asha@test.local' } })).toBe(0);
  });

  test('a verified record does not accept a wrong code (no bypass after verification)', async () => {
    const res = await verify('asha@test.local', wrongCode(lastCodeFor('asha@test.local')));
    expect(res.status).toBe(400);
  });

  test('step 3 creates a verified account with an optional profile photo; the token works once', async () => {
    const png = path.join(os.tmpdir(), 'avatar-test.png');
    fs.writeFileSync(png, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]));
    const res = await api().post('/api/auth/register/complete')
      .field('registrationToken', token).field('name', 'Asha Patil').field('displayName', 'Asha')
      .field('password', 'Secret123').field('role', 'TRAVELLER').field('phone', '+91 98765 43210')
      .attach('photo', png, { contentType: 'image/png' });
    expect(res.status).toBe(201);
    const user = await User.findOne({ where: { email: 'asha@test.local' } });
    expect(user).toMatchObject({ emailVerified: true, role: 'TRAVELLER', phone: '+91 9876543210' }); // stored normalised
    const profile = await UserProfile.findByPk(user.id);
    expect(profile.displayName).toBe('Asha');
    expect(profile.avatarPath).toMatch(/\.png$/);
    expect(await EmailVerification.count({ where: { purpose: 'REGISTER', email: 'asha@test.local' } })).toBe(0);

    expect((await complete(details(token))).status).toBe(400); // token is single-use
    const session = await login('asha@test.local');
    expect(session.status).toBe(200);
    expect(session.body.data.user).toMatchObject({ displayName: 'Asha', emailVerified: true });
    expect(session.body.data.user.avatarUrl).toMatch(/^\/uploads\/avatars\/.+\.png$/);
  });

  test('a registered email cannot start registration again (case-insensitive)', async () => {
    expect((await start('ASHA@test.local')).status).toBe(409);
  });

  test('too many wrong attempts lock the code; resend has a cooldown and replaces the old code', async () => {
    await start('lock@test.local').expect(201);
    const code = lastCodeFor('lock@test.local');
    for (let i = 0; i < 4; i += 1) expect((await verify('lock@test.local', wrongCode(code))).status).toBe(400);
    expect((await verify('lock@test.local', wrongCode(code))).status).toBe(429);
    expect((await verify('lock@test.local', code)).status).toBe(429);

    const early = await resend('lock@test.local');
    expect(early.status).toBe(429);
    expect(early.body.retryAfterSeconds).toBeGreaterThan(0);

    await EmailVerification.update({ lastSentAt: new Date(Date.now() - 61000) }, { where: { email: 'lock@test.local' } });
    expect((await resend('lock@test.local')).status).toBe(200);
    const fresh = lastCodeFor('lock@test.local');
    if (fresh !== code) expect((await verify('lock@test.local', code)).status).toBe(400);
    expect((await verify('lock@test.local', fresh)).status).toBe(200);
  });

  test('expired code is rejected', async () => {
    await start('late@test.local').expect(201);
    await EmailVerification.update({ expiresAt: new Date(Date.now() - 1000) }, { where: { email: 'late@test.local' } });
    const res = await verify('late@test.local', lastCodeFor('late@test.local'));
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/expired/);
  });

  test('hourly send cap', async () => {
    await EmailVerification.update({ lastSentAt: new Date(Date.now() - 61000), sendCount: 5 }, { where: { email: 'late@test.local' } });
    const res = await resend('late@test.local');
    expect(res.status).toBe(429);
    expect(res.body.message).toMatch(/Too many verification emails/);
  });

  test('manager: phone required; account is PENDING and manager features stay locked until KYC approval', async () => {
    await start('mgr@test.local').expect(201);
    const t = (await verify('mgr@test.local', lastCodeFor('mgr@test.local'))).body.data.registrationToken;
    expect((await complete(details(t, { role: 'MANAGER' }))).status).toBe(400); // no phone
    expect((await complete(details(t, { role: 'MANAGER', phone: '+91 91234 56789' }))).status).toBe(201);
    const res = await login('mgr@test.local');
    expect(res.body.data.user).toMatchObject({ role: 'MANAGER', managerStatus: 'PENDING', emailVerified: true });
    const hotels = await api().get('/api/manager/hotels').set('Authorization', `Bearer ${res.body.data.token}`);
    expect(hotels.status).toBe(403);
  });

  test('legacy unverified accounts cannot log in and can re-register with the same email', async () => {
    const legacy = await createUser('TRAVELLER', { email: 'legacy@test.local', emailVerified: false });
    const res = await login('legacy@test.local', 'Passw0rd!test');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('EMAIL_NOT_VERIFIED');
    expect((await api().get('/api/auth/me').set(legacy.auth)).status).toBe(401);

    await start('legacy@test.local').expect(201);
    const t = (await verify('legacy@test.local', lastCodeFor('legacy@test.local'))).body.data.registrationToken;
    expect((await complete(details(t))).status).toBe(201);
    expect(await User.count({ where: { email: 'legacy@test.local' } })).toBe(1);
    expect((await login('legacy@test.local')).status).toBe(200);
  });

  test('if the email cannot be sent, no code is stored and an error is returned', async () => {
    const AppError = require('../src/utils/AppError');
    const spy = jest.spyOn(mail, 'send').mockRejectedValueOnce(new AppError(503, 'Email service is not configured on the server.'));
    const res = await start('fail@test.local');
    expect(res.status).toBe(503);
    expect(await EmailVerification.count({ where: { email: 'fail@test.local' } })).toBe(0);
    spy.mockRestore();
  });
});
