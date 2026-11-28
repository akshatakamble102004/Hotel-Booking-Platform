jest.mock('../src/services/greenService', () => ({ recomputeGreenScores: jest.fn().mockResolvedValue(0) }));

const { api, resetDb, createUser, createHotelWithRoom, day, sequelize } = require('./helpers');
const { PoiCache } = require('../src/models');

beforeAll(resetDb);
afterAll(() => sequelize.close());

test('trip planner builds a day-by-day itinerary that respects the budget', async () => {
  const manager = await createUser('MANAGER');
  const traveller = await createUser('TRAVELLER');
  const { hotel } = await createHotelWithRoom(manager, { basePrice: 1000 });
  const rows = [];
  ['restaurant', 'cafe', 'attraction', 'shopping', 'park'].forEach((category, c) => {
    for (let i = 0; i < 8; i += 1) {
      rows.push({
        category, name: `${category} ${i}`, latitude: 13.75 + 0.001 * i, longitude: 100.5 + 0.001 * c, source: 'demo',
        metadata: { priceLevel: i % 2, indoor: true, interests: ['food', 'culture'] },
      });
    }
  });
  await PoiCache.bulkCreate(rows);

  const budget = 2 * 1000 + 1200; // two hotel nights + 1,200 for activities
  const res = await api().post('/api/trips/plan').set(traveller.auth)
    .send({ hotelId: hotel.id, startDate: day(5), days: 2, budget, travellers: 1, interests: ['food'] });
  expect(res.status).toBe(200);
  const { plan, estimatedTotal, estimatedAccommodationCost } = res.body.data;
  expect(plan).toHaveLength(2);
  expect(plan[0].items.map((i) => i.slot)).toEqual(['Breakfast', 'Morning visit', 'Lunch', 'Afternoon', 'Dinner', 'Evening activity']);
  expect(estimatedAccommodationCost).toBe(2000);
  expect(estimatedTotal).toBeLessThanOrEqual(budget);
  const ids = plan.flatMap((d) => d.items.map((i) => i.place.id));
  expect(new Set(ids).size).toBe(ids.length); // no place repeated
  expect(res.body.data.withinBudget).toBe(true);

  // A budget that only covers the hotel: cheapest options are chosen and the overspend is reported.
  const tight = await api().post('/api/trips/plan').set(traveller.auth)
    .send({ hotelId: hotel.id, startDate: day(5), days: 2, budget: 2000, travellers: 1, interests: ['food'] });
  expect(tight.body.data.plan[0].items.every((i) => i.estimatedCostPerPerson <= 250)).toBe(true);
});

test('planner validates input', async () => {
  const traveller = await createUser('TRAVELLER');
  const res = await api().post('/api/trips/plan').set(traveller.auth).send({ startDate: 'tomorrow', days: 40, budget: -1 });
  expect(res.status).toBe(400);
});
