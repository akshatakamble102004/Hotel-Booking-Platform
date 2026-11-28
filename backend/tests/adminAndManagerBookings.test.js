jest.mock('../src/services/mlClient', () => ({
  post: jest.fn(async (path, body) => {
    if (path === '/pricing/quote') {
      return { policy_version: 'test', explanation: 'test', nights: body.nights.map((n) => ({ date: n.date, multiplier: 1.0, demand_bucket: 'Medium' })) };
    }
    throw new Error(`unexpected ML call ${path}`);
  }),
  get: jest.fn(),
  logPrediction: jest.fn(),
  isAvailable: jest.fn().mockResolvedValue(false),
}));
jest.mock('../src/services/greenService', () => ({ recomputeGreenScores: jest.fn().mockResolvedValue(0) }));

const path = require('path');
const fs = require('fs');
const os = require('os');
const { api, resetDb, createUser, createHotelWithRoom, day, PASSWORD, sequelize } = require('./helpers');
const { Booking, ActivityLog } = require('../src/models');

beforeAll(resetDb);
afterAll(() => sequelize.close());

async function book(traveller, hotel, room, from, to) {
  const q = await api().get(`/api/hotels/${hotel.id}/rooms/${room.id}/quote`).set(traveller.auth).query({ checkIn: from, checkOut: to, guests: 1 });
  return api().post('/api/bookings').set(traveller.auth).send({ quoteToken: q.body.data.quoteToken });
}

describe('role-aware login', () => {
  test('admin can log in through the admin option; other portals are refused after the password check', async () => {
    const admin = await createUser('ADMIN');
    const ok = await api().post('/api/auth/login').send({ email: admin.user.email, password: PASSWORD, role: 'ADMIN' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.user.role).toBe('ADMIN');
    const wrongPortal = await api().post('/api/auth/login').send({ email: admin.user.email, password: PASSWORD, role: 'TRAVELLER' });
    expect(wrongPortal.status).toBe(403);
    expect(wrongPortal.body.message).toMatch(/administrator account/);
    // A wrong password never reveals the account type.
    const bad = await api().post('/api/auth/login').send({ email: admin.user.email, password: 'nope12345', role: 'TRAVELLER' });
    expect(bad.status).toBe(401);
  });

  test('travellers and managers cannot reach admin APIs', async () => {
    const t = await createUser('TRAVELLER');
    const m = await createUser('MANAGER');
    for (const p of ['/api/admin/users', '/api/admin/hotels', '/api/admin/bookings', '/api/admin/analytics', '/api/admin/activity', '/api/admin/managers']) {
      expect((await api().get(p).set(t.auth)).status).toBe(403);
      expect((await api().get(p).set(m.auth)).status).toBe(403);
    }
  });
});

describe('complete manager KYC flow', () => {
  test('register -> KYC pending -> admin approves -> manager features unlocked; rejection allows resubmission', async () => {
    const pdf = path.join(os.tmpdir(), 'kyc-flow.pdf');
    fs.writeFileSync(pdf, '%PDF-1.4 flow test');
    const admin = await createUser('ADMIN');
    const reg = await api().post('/api/auth/register').send({ name: 'Flow Manager', email: 'flow.manager@test.local', password: 'Secret123', role: 'MANAGER' });
    const auth = { Authorization: `Bearer ${reg.body.data.token}` };
    expect(reg.body.data.user.managerStatus).toBe('PENDING');
    expect((await api().get('/api/manager/hotels').set(auth)).status).toBe(403);

    const submit = (name) => api().post('/api/kyc').set(auth)
      .field('fullName', 'Flow Manager').field('phone', '+91 98765 43210').field('businessName', name).field('propertyAddress', '12 MG Road, Pune')
      .attach('idDocument', pdf, { contentType: 'application/pdf' }).attach('propertyDocument', pdf, { contentType: 'application/pdf' });

    const first = await submit('First Try Hotels');
    expect(first.status).toBe(201);
    expect((await submit('Duplicate')).status).toBe(409); // one pending request at a time
    expect((await api().get('/api/admin/kyc?status=PENDING').set(admin.auth)).body.data.map((k) => k.id)).toContain(first.body.data.id);

    await api().patch(`/api/admin/kyc/${first.body.data.id}`).set(admin.auth).send({ status: 'REJECTED', reason: 'ID photo unreadable' }).expect(200);
    const afterReject = await api().get('/api/manager/kyc').set(auth);
    expect(afterReject.body.data.managerStatus).toBe('REJECTED');
    expect(afterReject.body.data.requests[0].reviewReason).toBe('ID photo unreadable');

    const second = await submit('Second Try Hotels'); // resubmission after rejection
    expect(second.status).toBe(201);
    expect((await api().get('/api/auth/me').set(auth)).body.data.managerStatus).toBe('PENDING');
    await api().patch(`/api/admin/kyc/${second.body.data.id}`).set(admin.auth).send({ status: 'APPROVED' }).expect(200);

    expect((await api().get('/api/auth/me').set(auth)).body.data.managerStatus).toBe('APPROVED');
    for (const p of ['/api/manager/hotels', '/api/manager/rooms', '/api/manager/bookings', '/api/manager/inventory', '/api/manager/restaurant-inventory']) {
      expect((await api().get(p).set(auth)).status).toBe(200);
    }
    const actions = (await ActivityLog.findAll({ attributes: ['action'], raw: true })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['USER_REGISTERED', 'KYC_SUBMITTED', 'KYC_REJECTED', 'KYC_APPROVED']));
  });
});

describe('manager booking management', () => {
  test('lists only own hotels\' bookings; cancel releases inventory; complete only after check-in', async () => {
    const m = await createUser('MANAGER');
    const other = await createUser('MANAGER');
    const t = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(m, { totalUnits: 1 });
    const b = await book(t, hotel, room, day(10), day(12));
    expect(b.status).toBe(201);

    const list = await api().get('/api/manager/bookings?when=upcoming').set(m.auth);
    expect(list.body.data.items.map((x) => x.id)).toEqual([b.body.data.id]);
    expect(list.body.data.items[0].guest.email).toBe(t.user.email);
    expect((await api().get('/api/manager/bookings').set(other.auth)).body.data.items).toHaveLength(0);
    expect((await api().patch(`/api/manager/bookings/${b.body.data.id}`).set(other.auth).send({ action: 'cancel', reason: 'x'.repeat(5) })).status).toBe(404);

    expect((await api().patch(`/api/manager/bookings/${b.body.data.id}`).set(m.auth).send({ action: 'complete' })).status).toBe(400);
    expect((await api().patch(`/api/manager/bookings/${b.body.data.id}`).set(m.auth).send({ action: 'cancel' })).status).toBe(400); // reason required
    const cancel = await api().patch(`/api/manager/bookings/${b.body.data.id}`).set(m.auth).send({ action: 'cancel', reason: 'Room under maintenance' });
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.status).toBe('CANCELLED');

    // the room-nights are bookable again, and the traveller sees who cancelled and why
    expect((await book(t, hotel, room, day(10), day(12))).status).toBe(201);
    const mine = await api().get(`/api/bookings/${b.body.data.id}`).set(t.auth);
    expect(mine.body.data.cancellationReason).toBe('Room under maintenance');
  });

  test('a stay that has started can be marked completed', async () => {
    const m = await createUser('MANAGER');
    const t = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(m);
    const b = await book(t, hotel, room, day(1), day(2));
    await Booking.update({ checkIn: day(0), checkOut: day(1) }, { where: { id: b.body.data.id } }); // simulate arrival day
    const done = await api().patch(`/api/manager/bookings/${b.body.data.id}`).set(m.auth).send({ action: 'complete' });
    expect(done.status).toBe(200);
    expect(done.body.data.status).toBe('COMPLETED');
  });
});

describe('admin platform management', () => {
  test('users, managers, hotels, bookings, analytics and activity come from the database', async () => {
    const admin = await createUser('ADMIN');
    const users = await api().get('/api/admin/users?role=MANAGER').set(admin.auth);
    expect(users.status).toBe(200);
    expect(users.body.data.items.every((u) => u.role === 'MANAGER')).toBe(true);
    expect(users.body.data.items[0]).not.toHaveProperty('passwordHash');
    const managers = await api().get('/api/admin/managers').set(admin.auth);
    expect(managers.body.data.some((x) => x.latestKyc && x.latestKyc.status === 'APPROVED')).toBe(true);
    expect((await api().get('/api/admin/hotels').set(admin.auth)).body.data.total).toBeGreaterThan(0);
    expect((await api().get('/api/admin/bookings?status=CANCELLED').set(admin.auth)).body.data.items.every((b) => b.status === 'CANCELLED')).toBe(true);
    const stats = (await api().get('/api/admin/analytics').set(admin.auth)).body.data;
    expect(stats.users.travellers).toBeGreaterThan(0);
    expect(stats.bookings.total).toBeGreaterThan(0);
    expect((await api().get('/api/admin/activity').set(admin.auth)).body.data.total).toBeGreaterThan(0);
  });

  test('hiding a hotel removes it from travellers but not from its manager; restoring brings it back', async () => {
    const admin = await createUser('ADMIN');
    const m = await createUser('MANAGER');
    const t = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(m);
    await api().patch(`/api/admin/hotels/${hotel.id}/status`).set(admin.auth).send({ isActive: false, reason: 'Policy review' }).expect(200);
    expect((await api().get(`/api/hotels/${hotel.id}`)).status).toBe(404);
    expect((await api().get('/api/hotels?search=Test Hotel&pageSize=50')).body.data.items.map((h) => h.id)).not.toContain(hotel.id);
    expect((await api().get(`/api/hotels/${hotel.id}/rooms/${room.id}/quote`).set(t.auth).query({ checkIn: day(5), checkOut: day(6) })).status).toBe(404);
    expect((await api().get(`/api/manager/hotels/${hotel.id}`).set(m.auth)).status).toBe(200);
    await api().patch(`/api/admin/hotels/${hotel.id}/status`).set(admin.auth).send({ isActive: true }).expect(200);
    expect((await api().get(`/api/hotels/${hotel.id}`)).status).toBe(200);
  });

  test('suspended users are locked out immediately and can be reactivated; admins cannot suspend themselves', async () => {
    const admin = await createUser('ADMIN');
    const t = await createUser('TRAVELLER');
    await api().patch(`/api/admin/users/${t.user.id}/status`).set(admin.auth).send({ isActive: false }).expect(200);
    expect((await api().get('/api/auth/me').set(t.auth)).status).toBe(401);
    expect((await api().post('/api/auth/login').send({ email: t.user.email, password: PASSWORD })).status).toBe(403);
    await api().patch(`/api/admin/users/${t.user.id}/status`).set(admin.auth).send({ isActive: true }).expect(200);
    expect((await api().get('/api/auth/me').set(t.auth)).status).toBe(200);
    expect((await api().patch(`/api/admin/users/${admin.user.id}/status`).set(admin.auth).send({ isActive: false })).status).toBe(400);
  });
});
