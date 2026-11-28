jest.mock('../src/services/greenService', () => ({ recomputeGreenScores: jest.fn().mockResolvedValue(0) }));

const { api, resetDb, createUser, createHotelWithRoom, sequelize } = require('./helpers');

beforeAll(resetDb);
afterAll(() => sequelize.close());

const calendarStats = async (roomId) => {
  const [[row]] = await sequelize.query(
    'SELECT COUNT(*)::int AS nights, MIN(units_available) AS min, MAX(units_available) AS max FROM room_calendar WHERE room_id = :roomId',
    { replacements: { roomId } },
  );
  return row;
};

describe('hotel CRUD', () => {
  test('create, read, update, delete with validation and ownership', async () => {
    const m = await createUser('MANAGER');
    const other = await createUser('MANAGER');
    const bad = await api().post('/api/manager/hotels').set(m.auth).send({ name: 'X', latitude: 200 });
    expect(bad.status).toBe(400);

    const { hotel } = await createHotelWithRoom(m);
    expect((await api().get(`/api/manager/hotels/${hotel.id}`).set(m.auth)).status).toBe(200);
    expect((await api().get(`/api/manager/hotels/${hotel.id}`).set(other.auth)).status).toBe(404);
    expect((await api().put(`/api/manager/hotels/${hotel.id}`).set(other.auth).send({ name: 'Hijack' })).status).toBe(404);

    const upd = await api().put(`/api/manager/hotels/${hotel.id}`).set(m.auth).send({ name: 'Renamed Hotel', amenities: ['Pool'] });
    expect(upd.body.data.name).toBe('Renamed Hotel');
    expect((await api().get(`/api/hotels/${hotel.id}`)).body.data.name).toBe('Renamed Hotel');

    expect((await api().delete(`/api/manager/hotels/${hotel.id}`).set(m.auth)).status).toBe(200);
    expect((await api().get(`/api/hotels/${hotel.id}`)).status).toBe(404);
  });
});

describe('room CRUD and calendar', () => {
  test('creating a room initialises a one-year calendar', async () => {
    const m = await createUser('MANAGER');
    const { room } = await createHotelWithRoom(m, { totalUnits: 5 });
    const stats = await calendarStats(room.id);
    expect(stats.nights).toBeGreaterThanOrEqual(365);
    expect(stats.min).toBe(5);
  });

  test('changing total units updates future availability', async () => {
    const m = await createUser('MANAGER');
    const { room } = await createHotelWithRoom(m, { totalUnits: 5 });
    await api().put(`/api/manager/rooms/${room.id}`).set(m.auth).send({ totalUnits: 8 }).expect(200);
    expect((await calendarStats(room.id)).min).toBe(8);
    await api().put(`/api/manager/rooms/${room.id}`).set(m.auth).send({ totalUnits: 3 }).expect(200);
    expect((await calendarStats(room.id)).max).toBe(3);
  });

  test('room validation and ownership', async () => {
    const m = await createUser('MANAGER');
    const other = await createUser('MANAGER');
    const { hotel, room } = await createHotelWithRoom(m);
    expect((await api().post('/api/manager/rooms').set(m.auth).send({ hotelId: hotel.id, roomType: 'Standard Room', capacity: 0, basePrice: -5, totalUnits: 1 })).status).toBe(400);
    expect((await api().post('/api/manager/rooms').set(other.auth).send({ hotelId: hotel.id, roomType: 'Standard Room', capacity: 2, basePrice: 10, totalUnits: 1 })).status).toBe(404);
    expect((await api().put(`/api/manager/rooms/${room.id}`).set(other.auth).send({ basePrice: 1 })).status).toBe(404);
    expect((await api().delete(`/api/manager/rooms/${room.id}`).set(m.auth)).status).toBe(200);
  });
});
