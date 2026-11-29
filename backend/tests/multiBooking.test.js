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

const { api, resetDb, createUser, createHotelWithRoom, day, sequelize } = require('./helpers');
const { Booking } = require('../src/models');

beforeAll(resetDb);
afterAll(() => sequelize.close());

async function quote(t, hotel, room, from, to, guests = 1) {
  return api().get(`/api/hotels/${hotel.id}/rooms/${room.id}/quote`).set(t.auth).query({ checkIn: from, checkOut: to, guests });
}
async function book(t, hotel, room, from, to, guests = 1) {
  const q = await quote(t, hotel, room, from, to, guests);
  if (q.status !== 200) return q;
  return api().post('/api/bookings').set(t.auth).send({ quoteToken: q.body.data.quoteToken });
}
async function setStatus(bookingId, status) {
  await Booking.update({ status }, { where: { id: bookingId } });
}

describe('one active booking per traveller per hotel', () => {
  test('1. first booking at Hotel ABC succeeds', async () => {
    const m = await createUser('MANAGER');
    const t = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(m, { totalUnits: 5 });
    const res = await book(t, hotel, room, day(60), day(62));
    expect(res.status).toBe(201);
  });

  test('2 and 3. a second booking at the same hotel is blocked while the first is CONFIRMED', async () => {
    const m = await createUser('MANAGER');
    const t = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(m, { totalUnits: 5 });
    const first = await book(t, hotel, room, day(60), day(62));
    expect(first.status).toBe(201);
    const again = await book(t, hotel, room, day(70), day(72));
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('ACTIVE_BOOKING_EXISTS');
    expect(again.body.activeBooking).toMatchObject({ id: first.body.data.id, status: 'CONFIRMED' });
    expect(await Booking.count({ where: { userId: t.user.id } })).toBe(1);
  });

  test('4. the same traveller can book a different hotel', async () => {
    const m = await createUser('MANAGER');
    const t = await createUser('TRAVELLER');
    const abc = await createHotelWithRoom(m, { totalUnits: 5 });
    const xyz = await createHotelWithRoom(m, { totalUnits: 5 });
    expect((await book(t, abc.hotel, abc.room, day(60), day(62))).status).toBe(201);
    expect((await book(t, xyz.hotel, xyz.room, day(60), day(62))).status).toBe(201);
  });

  test('5. another traveller can book the same hotel while rooms are available', async () => {
    const m = await createUser('MANAGER');
    const t1 = await createUser('TRAVELLER');
    const t2 = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(m, { totalUnits: 5 });
    expect((await book(t1, hotel, room, day(60), day(62))).status).toBe(201);
    expect((await book(t2, hotel, room, day(60), day(62))).status).toBe(201);
  });

  test('6. after the booking is cancelled, the traveller can book the hotel again', async () => {
    const m = await createUser('MANAGER');
    const t = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(m, { totalUnits: 5 });
    const first = await book(t, hotel, room, day(60), day(62));
    expect((await api().post(`/api/bookings/${first.body.data.id}/cancel`).set(t.auth)).status).toBe(200);
    expect((await book(t, hotel, room, day(70), day(72))).status).toBe(201);
  });

  test('7. after the stay is completed, the traveller can book the hotel again', async () => {
    const m = await createUser('MANAGER');
    const t = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(m, { totalUnits: 5 });
    const first = await book(t, hotel, room, day(60), day(62));
    await setStatus(first.body.data.id, 'COMPLETED');
    expect((await book(t, hotel, room, day(70), day(72))).status).toBe(201);
  });

  test('8. a direct API call with a valid quote cannot bypass the restriction', async () => {
    const m = await createUser('MANAGER');
    const t = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(m, { totalUnits: 5 });
    await book(t, hotel, room, day(60), day(62));
    // A fresh quote and a direct POST, bypassing any front-end button.
    const q = await quote(t, hotel, room, day(80), day(81));
    const direct = await api().post('/api/bookings').set(t.auth).send({ quoteToken: q.body.data.quoteToken, hotelId: hotel.id === 0 ? 0 : 999999 });
    expect(direct.status).toBe(409);
    expect(direct.body.code).toBe('ACTIVE_BOOKING_EXISTS');
  });

  test('simultaneous requests from one traveller for the same hotel create only one booking', async () => {
    const m = await createUser('MANAGER');
    const t = await createUser('TRAVELLER');
    const a = await createHotelWithRoom(m, { totalUnits: 5 });
    const qa = await quote(t, a.hotel, a.room, day(90), day(91));
    const qb = await quote(t, a.hotel, a.room, day(100), day(101));
    const results = await Promise.all([
      api().post('/api/bookings').set(t.auth).send({ quoteToken: qa.body.data.quoteToken }),
      api().post('/api/bookings').set(t.auth).send({ quoteToken: qb.body.data.quoteToken }),
    ]);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await Booking.count({ where: { userId: t.user.id, status: 'CONFIRMED' } })).toBe(1);
  });

  test('the same quote sent twice (double click or retry) creates only one booking', async () => {
    const m = await createUser('MANAGER');
    const t = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(m, { totalUnits: 5 });
    const q = await quote(t, hotel, room, day(180), day(181), 2);
    const results = await Promise.all([1, 2].map(() => api().post('/api/bookings').set(t.auth).send({ quoteToken: q.body.data.quoteToken })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await Booking.count({ where: { userId: t.user.id } })).toBe(1);
  });

  test('the hotel page endpoint reports the active booking, and nothing once it is cancelled', async () => {
    const m = await createUser('MANAGER');
    const t = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(m, { totalUnits: 5 });
    expect((await api().get(`/api/travellers/me/hotels/${hotel.id}/active-booking`).set(t.auth)).body.data).toBeNull();
    const first = await book(t, hotel, room, day(60), day(62));
    const active = await api().get(`/api/travellers/me/hotels/${hotel.id}/active-booking`).set(t.auth);
    expect(active.body.data).toMatchObject({ id: first.body.data.id, checkIn: day(60), checkOut: day(62) });
    await api().post(`/api/bookings/${first.body.data.id}/cancel`).set(t.auth).expect(200);
    expect((await api().get(`/api/travellers/me/hotels/${hotel.id}/active-booking`).set(t.auth)).body.data).toBeNull();
  });
});
