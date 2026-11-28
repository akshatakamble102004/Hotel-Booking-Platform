jest.mock('../src/services/greenService', () => ({ recomputeGreenScores: jest.fn().mockResolvedValue(0) }));

const { api, resetDb, createUser, createHotelWithRoom, day, sequelize } = require('./helpers');
const { alertsFor } = require('../src/services/inventoryService');

beforeAll(resetDb);
afterAll(() => sequelize.close());

describe('alert rules', () => {
  test('low stock triggers at quantity <= reorder level', () => {
    expect(alertsFor({ quantity: 10, reorderLevel: 10 })).toContain('LOW_STOCK');
    expect(alertsFor({ quantity: 11, reorderLevel: 10 })).not.toContain('LOW_STOCK');
  });

  test('expiry alerts follow the configurable threshold', () => {
    expect(alertsFor({ quantity: 5, reorderLevel: 1, expiryDate: day(-1) })).toEqual(['EXPIRED']);
    expect(alertsFor({ quantity: 5, reorderLevel: 1, expiryDate: day(5) }, 7)).toEqual(['EXPIRING_SOON']);
    expect(alertsFor({ quantity: 5, reorderLevel: 1, expiryDate: day(10) }, 7)).toEqual([]);
  });
});

describe('inventory API', () => {
  test('hotel and restaurant inventories are separate; CRUD, adjust, filter, ownership', async () => {
    const m = await createUser('MANAGER');
    const other = await createUser('MANAGER');
    const { hotel } = await createHotelWithRoom(m);

    const towels = await api().post('/api/manager/inventory').set(m.auth)
      .send({ hotelId: hotel.id, name: 'Towels', quantity: 5, unit: 'pcs', reorderLevel: 10 });
    expect(towels.status).toBe(201);
    expect(towels.body.data.alerts).toEqual(['LOW_STOCK']);

    const milk = await api().post('/api/manager/restaurant-inventory').set(m.auth)
      .send({ hotelId: hotel.id, name: 'Milk', quantity: 20, unit: 'l', reorderLevel: 5, expiryDate: day(2) });
    expect(milk.body.data.alerts).toEqual(['EXPIRING_SOON']);

    const hotelList = await api().get('/api/manager/inventory').set(m.auth);
    expect(hotelList.body.data.items.map((i) => i.name)).toEqual(['Towels']);
    expect(hotelList.body.data.summary.lowStock).toBe(1);
    const restList = await api().get('/api/manager/restaurant-inventory?alert=EXPIRING_SOON').set(m.auth);
    expect(restList.body.data.items.map((i) => i.name)).toEqual(['Milk']);

    const adj = await api().patch(`/api/manager/inventory/${towels.body.data.id}/quantity`).set(m.auth).send({ delta: 20 });
    expect(adj.body.data.alerts).toEqual([]);
    expect((await api().patch(`/api/manager/inventory/${towels.body.data.id}/quantity`).set(m.auth).send({ delta: -100 })).status).toBe(400);

    // A restaurant item cannot be edited through the hotel-inventory route.
    expect((await api().put(`/api/manager/inventory/${milk.body.data.id}`).set(m.auth).send({ quantity: 1 })).status).toBe(404);
    expect((await api().put(`/api/manager/inventory/${towels.body.data.id}`).set(other.auth).send({ quantity: 1 })).status).toBe(404);
    expect((await api().post('/api/manager/inventory').set(m.auth).send({ hotelId: hotel.id, name: 'Bad', quantity: -1, unit: 'x', reorderLevel: 1 })).status).toBe(400);
    expect((await api().delete(`/api/manager/inventory/${towels.body.data.id}`).set(m.auth)).status).toBe(200);
  });
});
