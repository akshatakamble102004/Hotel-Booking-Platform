// The ML pricing call is replaced by a fixed 1.2x policy so these tests exercise only backend logic.
jest.mock('../src/services/mlClient', () => ({
  post: jest.fn(async (path, body) => {
    if (path === '/pricing/quote') {
      return {
        policy_version: 'test-policy',
        explanation: 'test',
        nights: body.nights.map((n) => ({ date: n.date, multiplier: 1.2, demand_bucket: 'High' })),
      };
    }
    throw new Error(`unexpected ML call ${path}`);
  }),
  get: jest.fn(),
  logPrediction: jest.fn(),
  isAvailable: jest.fn().mockResolvedValue(false),
}));
jest.mock('../src/services/greenService', () => ({ recomputeGreenScores: jest.fn().mockResolvedValue(0) }));

const { api, resetDb, createUser, createHotelWithRoom, day, sequelize } = require('./helpers');

beforeAll(resetDb);
afterAll(() => sequelize.close());

async function quote(traveller, hotel, room, checkIn, checkOut, guests = 1) {
  return api().get(`/api/hotels/${hotel.id}/rooms/${room.id}/quote`).set(traveller.auth).query({ checkIn, checkOut, guests });
}

describe('quotes and bookings', () => {
  let manager;
  beforeAll(async () => { manager = await createUser('MANAGER'); });

  test('quote applies Base x Multiplier and booking saves the quoted nightly prices', async () => {
    const t = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(manager, { totalUnits: 3, basePrice: 4000 });
    const q = await quote(t, hotel, room, day(10), day(12), 2);
    expect(q.status).toBe(200);
    expect(q.body.data.nights.map((n) => n.price)).toEqual([4800, 4800]);
    expect(q.body.data.totalPrice).toBe(9600);

    const b = await api().post('/api/bookings').set(t.auth).send({ quoteToken: q.body.data.quoteToken });
    expect(b.status).toBe(201);
    expect(b.body.data.totalPrice).toBe(9600);
    expect(b.body.data.nights).toHaveLength(2);

    // Business rule: changing the base price later never changes an existing booking.
    await api().put(`/api/manager/rooms/${room.id}`).set(manager.auth).send({ basePrice: 9999 }).expect(200);
    const after = await api().get(`/api/bookings/${b.body.data.id}`).set(t.auth);
    expect(after.body.data.totalPrice).toBe(9600);
    expect(after.body.data.nights.map((n) => n.price)).toEqual([4800, 4800]);
  });

  test('invalid stays are rejected', async () => {
    const t = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(manager, { capacity: 2 });
    expect((await quote(t, hotel, room, day(5), day(5))).status).toBe(400);
    expect((await quote(t, hotel, room, day(-2), day(1))).status).toBe(400);
    expect((await quote(t, hotel, room, day(5), day(6), 3)).status).toBe(400);
    expect((await quote(t, hotel, room, '2026-02-30', day(6))).status).toBe(400);
  });

  test('a room-night cannot be double-booked by concurrent travellers', async () => {
    const { hotel, room } = await createHotelWithRoom(manager, { totalUnits: 1 });
    const travellers = await Promise.all([1, 2, 3, 4, 5].map(() => createUser('TRAVELLER')));
    const quotes = await Promise.all(travellers.map((t) => quote(t, hotel, room, day(20), day(22))));
    quotes.forEach((q) => expect(q.body.data.available).toBe(true));

    const results = await Promise.all(travellers.map((t, i) => api().post('/api/bookings').set(t.auth)
      .send({ quoteToken: quotes[i].body.data.quoteToken })));
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    expect(results.find((r) => r.status === 409).body.message).toBe('Room is no longer available');

    const [[{ min }]] = await sequelize.query(
      'SELECT MIN(units_available) AS min FROM room_calendar WHERE room_id = :id AND date >= :a AND date < :b',
      { replacements: { id: room.id, a: day(20), b: day(22) } },
    );
    expect(min).toBe(0);
    const later = await quote(travellers[0], hotel, room, day(21), day(23));
    expect(later.body.data.available).toBe(false);
    expect(later.body.data.quoteToken).toBeUndefined();
  });

  test('a quote can only be used once, and only by its owner', async () => {
    const t = await createUser('TRAVELLER');
    const thief = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(manager, { totalUnits: 5 });
    const q = await quote(t, hotel, room, day(30), day(31));
    expect((await api().post('/api/bookings').set(thief.auth).send({ quoteToken: q.body.data.quoteToken })).status).toBe(403);
    expect((await api().post('/api/bookings').set(t.auth).send({ quoteToken: q.body.data.quoteToken })).status).toBe(201);
    expect((await api().post('/api/bookings').set(t.auth).send({ quoteToken: q.body.data.quoteToken })).status).toBe(409);
  });

  test('cancelling returns the nights to inventory; travellers only see their own bookings', async () => {
    const t = await createUser('TRAVELLER');
    const other = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(manager, { totalUnits: 1 });
    const q = await quote(t, hotel, room, day(40), day(41));
    const b = await api().post('/api/bookings').set(t.auth).send({ quoteToken: q.body.data.quoteToken });
    expect((await api().get(`/api/bookings/${b.body.data.id}`).set(other.auth)).status).toBe(404);
    expect((await api().post(`/api/bookings/${b.body.data.id}/cancel`).set(other.auth)).status).toBe(404);

    const c = await api().post(`/api/bookings/${b.body.data.id}/cancel`).set(t.auth);
    expect(c.status).toBe(200);
    expect(c.body.data.status).toBe('CANCELLED');
    expect((await quote(other, hotel, room, day(40), day(41))).body.data.available).toBe(true);
    expect((await api().post(`/api/bookings/${b.body.data.id}/cancel`).set(t.auth)).status).toBe(400);
  });

  test('cannot cancel once the free-cancellation window has passed', async () => {
    const t = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(manager, { totalUnits: 1 });
    await api().put(`/api/manager/hotels/${hotel.id}`).set(manager.auth).send({ freeCancellationHours: 720 }).expect(200);
    const q = await quote(t, hotel, room, day(3), day(4));
    const b = await api().post('/api/bookings').set(t.auth).send({ quoteToken: q.body.data.quoteToken });
    expect(b.body.data.canCancel).toBe(false);
    expect((await api().post(`/api/bookings/${b.body.data.id}/cancel`).set(t.auth)).status).toBe(400);
  });

  test('hotels and rooms with booking history cannot be deleted', async () => {
    const t = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(manager, { totalUnits: 2 });
    const q = await quote(t, hotel, room, day(50), day(51));
    await api().post('/api/bookings').set(t.auth).send({ quoteToken: q.body.data.quoteToken }).expect(201);
    expect((await api().delete(`/api/manager/rooms/${room.id}`).set(manager.auth)).status).toBe(409);
    expect((await api().delete(`/api/manager/hotels/${hotel.id}`).set(manager.auth)).status).toBe(409);
  });

  test('reducing units below booked nights is refused', async () => {
    const { hotel, room } = await createHotelWithRoom(manager, { totalUnits: 3 });
    for (const t of [await createUser('TRAVELLER'), await createUser('TRAVELLER')]) {
      const q = await quote(t, hotel, room, day(60), day(61));
      await api().post('/api/bookings').set(t.auth).send({ quoteToken: q.body.data.quoteToken }).expect(201);
    }
    const res = await api().put(`/api/manager/rooms/${room.id}`).set(manager.auth).send({ totalUnits: 1 });
    expect(res.status).toBe(409);
    expect((await api().put(`/api/manager/rooms/${room.id}`).set(manager.auth).send({ totalUnits: 2 })).status).toBe(200);
  });
});
