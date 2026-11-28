const fs = require('fs');
const os = require('os');
const path = require('path');
const { api, resetDb, createUser, sequelize, lastCodeFor, PASSWORD } = require('./helpers');
const { User, UserProfile, KycRequest, EmailVerification } = require('../src/models');

beforeAll(resetDb);
afterAll(() => sequelize.close());

const png = path.join(os.tmpdir(), 'profile-avatar.png');
fs.writeFileSync(png, Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]));
const fakePng = path.join(os.tmpdir(), 'not-an-image.png');
fs.writeFileSync(fakePng, 'this is text pretending to be a png');

const ADDRESS = { line1: '12 MG Road', line2: 'Near City Mall', city: 'Pune', state: 'Maharashtra', postalCode: '411001', country: 'IN' };

describe('personal information', () => {
  test('traveller reads, edits and persists all personal details', async () => {
    const t = await createUser('TRAVELLER');
    const empty = await api().get('/api/me/profile').set(t.auth);
    expect(empty.status).toBe(200);
    expect(empty.body.data).toMatchObject({ email: t.user.email, emailVerified: true, avatarUrl: null });

    const res = await api().patch('/api/me/profile').set(t.auth).send({
      name: 'Riya Sharma', displayName: 'Riya', phone: '+91 98765 43210', dateOfBirth: '1995-04-12',
      nationality: 'IN', gender: 'FEMALE', address: ADDRESS,
    });
    expect(res.status).toBe(200);
    const again = await api().get('/api/me/profile').set(t.auth);
    expect(again.body.data).toMatchObject({
      name: 'Riya Sharma', displayName: 'Riya', phone: '+91 9876543210', dateOfBirth: '1995-04-12', nationality: 'IN', gender: 'FEMALE', address: ADDRESS,
    });
    expect((await User.findByPk(t.user.id)).name).toBe('Riya Sharma');

    // clearing optional fields
    await api().patch('/api/me/profile').set(t.auth).send({ displayName: '', gender: null }).expect(200);
    const cleared = await api().get('/api/me/profile').set(t.auth);
    expect(cleared.body.data.displayName).toBeNull();
    expect(cleared.body.data.gender).toBeNull();
  });

  test('validation: Indian PIN/state/mobile, date of birth, unknown fields', async () => {
    const t = await createUser('TRAVELLER');
    const bad = (body) => api().patch('/api/me/profile').set(t.auth).send(body);
    expect((await bad({ address: { ...ADDRESS, postalCode: '011001' } })).status).toBe(400);
    expect((await bad({ address: { ...ADDRESS, state: 'Atlantis' } })).status).toBe(400);
    expect((await bad({ phone: '+91 12345 67890' })).status).toBe(400);
    expect((await bad({ phone: '+91 5876543210' })).status).toBe(400);
    expect((await bad({ dateOfBirth: '2030-01-01' })).status).toBe(400);
    expect((await bad({ dateOfBirth: '1990-02-30' })).status).toBe(400);
    expect((await bad({ gender: 'ROBOT' })).status).toBe(400);
    expect((await bad({ email: 'x@y.z' })).status).toBe(400); // email changes only via verification
    expect((await bad({ role: 'ADMIN' })).status).toBe(400);
    expect((await bad({ address: { line1: '1 Main St', city: 'London', postalCode: 'SW1A 1AA', country: 'GB' } })).status).toBe(200);
  });

  test('avatar upload, replace and remove; wrong content and wrong type are rejected', async () => {
    const t = await createUser('TRAVELLER');
    const up = await api().post('/api/me/avatar').set(t.auth).attach('avatar', png, { contentType: 'image/png' });
    expect(up.status).toBe(200);
    const first = up.body.data.avatarUrl;
    expect(first).toMatch(/^\/uploads\/avatars\/[0-9a-f-]+\.png$/);
    expect((await api().get(first)).status).toBe(200);

    const up2 = await api().post('/api/me/avatar').set(t.auth).attach('avatar', png, { contentType: 'image/png' });
    expect(up2.body.data.avatarUrl).not.toBe(first);
    expect((await api().get('/api/auth/me').set(t.auth)).body.data.avatarUrl).toBe(up2.body.data.avatarUrl);

    expect((await api().post('/api/me/avatar').set(t.auth).attach('avatar', fakePng, { contentType: 'image/png' })).status).toBe(400);
    expect((await api().post('/api/me/avatar').set(t.auth).attach('avatar', fakePng, { contentType: 'text/plain' })).status).toBe(400);

    await api().delete('/api/me/avatar').set(t.auth).expect(200);
    expect((await UserProfile.findByPk(t.user.id)).avatarPath).toBeNull();
  });

  test('change password requires the current password', async () => {
    const t = await createUser('TRAVELLER');
    expect((await api().put('/api/me/password').set(t.auth).send({ currentPassword: 'wrong', newPassword: 'NewPass123' })).status).toBe(400);
    expect((await api().put('/api/me/password').set(t.auth).send({ currentPassword: PASSWORD, newPassword: 'weak' })).status).toBe(400);
    expect((await api().put('/api/me/password').set(t.auth).send({ currentPassword: PASSWORD, newPassword: 'NewPass123' })).status).toBe(200);
    expect((await api().post('/api/auth/login').send({ email: t.user.email, password: PASSWORD })).status).toBe(401);
    expect((await api().post('/api/auth/login').send({ email: t.user.email, password: 'NewPass123' })).status).toBe(200);
  });

  test('email change: requires password, verifies the NEW address, keeps the old one until verified', async () => {
    const t = await createUser('TRAVELLER');
    const other = await createUser('TRAVELLER');
    const oldEmail = t.user.email;
    const startChange = (body) => api().post('/api/me/email-change').set(t.auth).send(body);

    expect((await startChange({ newEmail: 'new.addr@test.local', currentPassword: 'wrong' })).status).toBe(400);
    expect((await startChange({ newEmail: other.user.email, currentPassword: PASSWORD })).status).toBe(409);
    expect((await startChange({ newEmail: oldEmail, currentPassword: PASSWORD })).status).toBe(400);
    expect((await startChange({ newEmail: 'New.Addr@test.local', currentPassword: PASSWORD })).status).toBe(201);

    const pending = await api().get('/api/me/profile').set(t.auth);
    expect(pending.body.data).toMatchObject({ email: oldEmail, pendingEmail: 'new.addr@test.local' });

    const code = lastCodeFor('new.addr@test.local');
    const wrong = String((Number(code) + 1) % 1000000).padStart(6, '0');
    expect((await api().post('/api/me/email-change/verify').set(t.auth).send({ otp: wrong })).status).toBe(400);
    expect((await User.findByPk(t.user.id)).email).toBe(oldEmail); // failed attempt keeps the original

    const ok = await api().post('/api/me/email-change/verify').set(t.auth).send({ otp: code });
    expect(ok.status).toBe(200);
    expect(ok.body.data.email).toBe('new.addr@test.local');
    expect(await EmailVerification.count({ where: { userId: t.user.id } })).toBe(0);
    expect((await api().post('/api/auth/login').send({ email: 'new.addr@test.local', password: PASSWORD })).status).toBe(200);
    expect((await api().post('/api/auth/login').send({ email: oldEmail, password: PASSWORD })).status).toBe(401);
  });

  test('email change can be cancelled; expired code keeps the original email', async () => {
    const t = await createUser('TRAVELLER');
    await api().post('/api/me/email-change').set(t.auth).send({ newEmail: 'cancel.me@test.local', currentPassword: PASSWORD }).expect(201);
    await EmailVerification.update({ expiresAt: new Date(Date.now() - 1000) }, { where: { userId: t.user.id } });
    const res = await api().post('/api/me/email-change/verify').set(t.auth).send({ otp: lastCodeFor('cancel.me@test.local') });
    expect(res.status).toBe(400);
    expect((await User.findByPk(t.user.id)).email).toBe(t.user.email);
    await api().delete('/api/me/email-change').set(t.auth).expect(200);
    expect(await EmailVerification.count({ where: { userId: t.user.id } })).toBe(0);
  });

  test('manager edits personal details without touching KYC status or hotels; phone cannot be removed', async () => {
    const m = await createUser('MANAGER', { managerStatus: 'APPROVED', phone: '+91 90000 00001' });
    await KycRequest.create({ managerId: m.user.id, fullName: 'M', phone: '+91 90000 00001', businessName: 'Biz', propertyAddress: 'Addr', idDocument: 'a.pdf', idDocumentMime: 'application/pdf', propertyDocument: 'b.pdf', propertyDocumentMime: 'application/pdf', status: 'APPROVED' });
    await api().patch('/api/me/profile').set(m.auth).send({ name: 'New Name', address: ADDRESS, phone: '+91 91111 11111' }).expect(200);
    const user = await User.findByPk(m.user.id);
    expect(user.managerStatus).toBe('APPROVED');
    expect((await KycRequest.findOne({ where: { managerId: m.user.id } })).status).toBe('APPROVED');
    expect((await api().get('/api/manager/hotels').set(m.auth)).status).toBe(200);
    expect((await api().patch('/api/me/profile').set(m.auth).send({ phone: '' })).status).toBe(400);
  });

  test('personal info is private: no id-based access, admins/anonymous are refused', async () => {
    const a = await createUser('TRAVELLER');
    const b = await createUser('TRAVELLER');
    await api().patch('/api/me/profile').set(b.auth).send({ dateOfBirth: '1990-01-01' }).expect(200);
    const mine = await api().get('/api/me/profile').set(a.auth);
    expect(mine.body.data.email).toBe(a.user.email);
    expect(mine.body.data.dateOfBirth).toBeNull();
    expect((await api().get(`/api/me/profile/${b.user.id}`).set(a.auth)).status).toBe(404);
    expect((await api().get('/api/me/profile')).status).toBe(401);
    const admin = await createUser('ADMIN');
    expect((await api().get('/api/me/profile').set(admin.auth)).status).toBe(403);
    const me = await api().get('/api/auth/me').set(a.auth);
    expect(me.body.data).not.toHaveProperty('passwordHash');
    expect(me.body.data).not.toHaveProperty('dateOfBirth');
  });
});
