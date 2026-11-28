const { api, resetDb, createUser, PASSWORD, sequelize, registerVerified, verifiedRegistrationToken } = require('./helpers');
const { User } = require('../src/models');

beforeAll(resetDb);
afterAll(() => sequelize.close());

describe('authentication', () => {
  test('traveller can register, log in and read /me; password is hashed', async () => {
    const session = await registerVerified({ name: 'Ana', email: 'Ana@Example.com', password: 'secret123A', role: 'TRAVELLER' });
    expect(session.user).not.toHaveProperty('passwordHash');
    const stored = await User.scope('withPassword').findOne({ where: { email: 'ana@example.com' } });
    expect(stored.passwordHash).not.toBe('secret123A');
    expect(stored.passwordHash.startsWith('$2')).toBe(true);

    const login = await api().post('/api/auth/login').send({ email: 'ANA@example.com', password: 'secret123A' });
    expect(login.status).toBe(200);
    const me = await api().get('/api/auth/me').set('Authorization', `Bearer ${login.body.data.token}`);
    expect(me.body.data.email).toBe('ana@example.com');
  });

  test('manager registration starts with status PENDING', async () => {
    const session = await registerVerified({ name: 'Mo', email: 'mo@example.com', password: 'secret123A', role: 'MANAGER' });
    expect(session.user.managerStatus).toBe('PENDING');
  });

  test('admin role cannot be self-registered', async () => {
    const registrationToken = await verifiedRegistrationToken('eve@example.com');
    const reg = await api().post('/api/auth/register/complete').send({ registrationToken, name: 'Eve', password: 'secret123A', role: 'ADMIN' });
    expect(reg.status).toBe(400);
  });

  test('duplicate email (case-insensitive) is rejected at the first step', async () => {
    const reg = await api().post('/api/auth/register/start').send({ email: 'ana@EXAMPLE.com' });
    expect(reg.status).toBe(409);
  });

  test('weak password and missing name are rejected with structured errors', async () => {
    const registrationToken = await verifiedRegistrationToken('weak@example.com');
    const res = await api().post('/api/auth/register/complete').send({ registrationToken, name: 'X', password: 'short', role: 'TRAVELLER' });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors.length).toBeGreaterThan(1);
  });

  test('invalid email is rejected before any code is sent', async () => {
    expect((await api().post('/api/auth/register/start').send({ email: 'bad' })).status).toBe(400);
  });

  test('wrong password gives a generic 401', async () => {
    const { user } = await createUser('TRAVELLER');
    const res = await api().post('/api/auth/login').send({ email: user.email, password: `${PASSWORD}x` });
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid email or password');
  });

  test('missing or forged token is rejected', async () => {
    expect((await api().get('/api/auth/me')).status).toBe(401);
    expect((await api().get('/api/auth/me').set('Authorization', 'Bearer forged.token.value')).status).toBe(401);
  });
});
