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
const mail = require('../src/services/mailService');
const { Booking } = require('../src/models');

beforeAll(resetDb);
afterAll(() => sequelize.close());

async function quoteAndBook(traveller, hotel, room, from, to) {
  const q = await api().get(`/api/hotels/${hotel.id}/rooms/${room.id}/quote`).set(traveller.auth).query({ checkIn: from, checkOut: to, guests: 2 });
  return api().post('/api/bookings').set(traveller.auth).send({ quoteToken: q.body.data.quoteToken });
}

describe('booking confirmation email', () => {
  test('a successful booking emails the traveller\'s registered address with the booking details', async () => {
    const m = await createUser('MANAGER');
    const t = await createUser('TRAVELLER', { name: 'Riya Sharma' });
    const { hotel, room } = await createHotelWithRoom(m, { roomType: 'Premium Room', totalUnits: 3 });
    const before = mail.testOutbox.length;

    const res = await quoteAndBook(t, hotel, room, day(20), day(22));
    expect(res.status).toBe(201);
    expect(res.body.data.confirmationEmailSent).toBe(true);

    const sent = mail.testOutbox.slice(before);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(t.user.email);
    expect(sent[0].subject).toContain(`#${res.body.data.id}`);
    expect(sent[0].text).toContain('Your booking is confirmed!');
    expect(sent[0].text).toContain(`Booking ID: #${res.body.data.id}`);
    expect(sent[0].text).toContain('Room type: Premium Room');
    expect(sent[0].text).toContain('Number of guests: 2');
    expect(sent[0].text).toContain('Number of rooms: 1');
    expect(sent[0].text).toContain('Booking status: CONFIRMED');
  });

  test('if the email cannot be sent, the booking is still saved once and the response says so', async () => {
    const m = await createUser('MANAGER');
    const t = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(m, { totalUnits: 3 });
    const AppError = require('../src/utils/AppError');
    const spy = jest.spyOn(mail, 'send').mockRejectedValueOnce(new AppError(503, 'Email service is not configured on the server.'));

    const res = await quoteAndBook(t, hotel, room, day(30), day(31));
    expect(res.status).toBe(201);
    expect(res.body.data.confirmationEmailSent).toBe(false);
    expect(await Booking.count({ where: { userId: t.user.id } })).toBe(1);
    spy.mockRestore();
  });

  test('the same quote cannot create a second booking (no duplicates)', async () => {
    const m = await createUser('MANAGER');
    const t = await createUser('TRAVELLER');
    const { hotel, room } = await createHotelWithRoom(m, { totalUnits: 3 });
    const q = await api().get(`/api/hotels/${hotel.id}/rooms/${room.id}/quote`).set(t.auth).query({ checkIn: day(40), checkOut: day(41), guests: 1 });
    const first = await api().post('/api/bookings').set(t.auth).send({ quoteToken: q.body.data.quoteToken });
    const again = await api().post('/api/bookings').set(t.auth).send({ quoteToken: q.body.data.quoteToken });
    expect(first.status).toBe(201);
    expect(again.status).toBe(409);
    expect(await Booking.count({ where: { userId: t.user.id } })).toBe(1);
  });

  test('room types: a manager can save any listed type, and an unknown type is refused', async () => {
    const m = await createUser('MANAGER');
    const { hotel } = await createHotelWithRoom(m);
    const types = ['Standard Room', 'Family Suite', 'Accessible Room', 'Presidential Suite'];
    for (const roomType of types) {
      const r = await api().post('/api/manager/rooms').set(m.auth).send({ hotelId: hotel.id, roomType, capacity: 2, basePrice: 4000, totalUnits: 1 });
      expect(r.status).toBe(201);
      expect(r.body.data.roomType).toBe(roomType);
    }
    const bad = await api().post('/api/manager/rooms').set(m.auth).send({ hotelId: hotel.id, roomType: 'Penthouse Royale', capacity: 2, basePrice: 4000, totalUnits: 1 });
    expect(bad.status).toBe(400);
  });
});
