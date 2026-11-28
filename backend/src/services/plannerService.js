const { Op, fn, col } = require('sequelize');
const { Hotel, Room } = require('../models');
const AppError = require('../utils/AppError');
const { addDays, parseDate } = require('../utils/dates');
const { haversineKm } = require('../utils/geo');
const poiService = require('./poiService');
const weatherService = require('./weatherService');
const holidayService = require('./holidayService');

// Estimated spend per person by POI price level (1 = budget, 2 = mid, 3 = premium), in the platform currency.
const COST_BY_LEVEL = { 0: 0, 1: 250, 2: 800, 3: 2000 };

// Daily structure of the itinerary. `indoorWhenRainy` swaps outdoor POIs for indoor ones on rainy days.
const DAY_SLOTS = [
  { time: '08:30', slot: 'Breakfast', categories: ['cafe', 'restaurant'] },
  { time: '10:00', slot: 'Morning visit', categories: ['attraction', 'park'], indoorWhenRainy: true },
  { time: '13:00', slot: 'Lunch', categories: ['restaurant'] },
  { time: '15:00', slot: 'Afternoon', categories: ['attraction', 'shopping', 'park'], indoorWhenRainy: true },
  { time: '19:00', slot: 'Dinner', categories: ['restaurant'] },
  { time: '21:00', slot: 'Evening activity', categories: ['shopping', 'attraction', 'cafe'], indoorWhenRainy: true },
];

async function resolveAnchor({ hotelId, destination }) {
  if (hotelId) {
    const hotel = await Hotel.findByPk(hotelId);
    if (!hotel || !hotel.isActive) throw AppError.notFound('Selected hotel not found');
    const [minPrice] = await Room.findAll({ where: { hotelId }, attributes: [[fn('MIN', col('base_price')), 'min']], raw: true });
    return { lat: hotel.latitude, lon: hotel.longitude, label: hotel.name, hotel, nightlyPrice: Number(minPrice.min) || 0 };
  }
  const term = `%${destination}%`;
  const hotels = await Hotel.findAll({
    where: { isActive: true, [Op.or]: [{ city: { [Op.iLike]: term } }, { neighbourhood: { [Op.iLike]: term } }, { name: { [Op.iLike]: term } }] },
  });
  if (!hotels.length) {
    throw AppError.badRequest(`No listed properties near "${destination}". Try a city or area that has hotels on the platform.`);
  }
  const lat = hotels.reduce((s, h) => s + h.latitude, 0) / hotels.length;
  const lon = hotels.reduce((s, h) => s + h.longitude, 0) / hotels.length;
  return { lat, lon, label: destination, hotel: null, nightlyPrice: 0 };
}

function interestScore(poi, interests) {
  const tags = (poi.metadata && poi.metadata.interests) || [];
  const subtype = poi.metadata && poi.metadata.subtype;
  return interests.reduce((s, i) => s + (tags.includes(i) || subtype === i ? 1 : 0), 0);
}

/**
 * Greedy day-by-day itinerary. Each slot picks the unused POI with the best score:
 *   2 x interest matches + proximity to the previous stop - over-budget penalty,
 * restricted to indoor POIs on rainy days for weather-sensitive slots.
 */
async function planTrip({ hotelId, destination, startDate, days, budget, travellers = 1, interests = [] }) {
  if (!parseDate(startDate)) throw AppError.badRequest('Start date must be YYYY-MM-DD');
  const anchor = await resolveAnchor({ hotelId, destination });
  const pois = await poiService.findNearby({ latitude: anchor.lat, longitude: anchor.lon, radiusKm: 5, limit: 2000 });
  if (!pois.length) throw AppError.badRequest('No points of interest are known around this destination yet');

  const dates = Array.from({ length: days }, (_, i) => addDays(startDate, i));
  const [weather, holidays] = await Promise.all([
    weatherService.getDailyWeather(anchor.lat, anchor.lon, startDate, days),
    holidayService.holidayMapFor(dates),
  ]);

  const accommodationCost = anchor.nightlyPrice * days;
  const activityBudget = Math.max(0, budget - accommodationCost);
  const dailyPerPerson = activityBudget / days / Math.max(1, travellers);
  const used = new Set();
  const notes = [];
  if (accommodationCost > budget) notes.push('Your budget does not cover the selected hotel; only free or budget activities were suggested.');

  const plan = dates.map((date, dayIndex) => {
    const w = weather[dayIndex];
    const holiday = holidays.map[date] || null;
    let prev = { latitude: anchor.lat, longitude: anchor.lon };
    let spent = 0;
    const items = [];
    for (const slot of DAY_SLOTS) {
      const remaining = dailyPerPerson - spent;
      // Budget is a hard constraint: only affordable places are considered; if none are
      // affordable, the cheapest eligible place is chosen (and the overspend is reported).
      const pick = (affordableOnly) => {
        let best = null;
        for (const poi of pois) {
          if (used.has(poi.id) || !slot.categories.includes(poi.category)) continue;
          const indoor = poi.metadata && poi.metadata.indoor;
          if (w.rainy && slot.indoorWhenRainy && !indoor) continue;
          const cost = COST_BY_LEVEL[(poi.metadata && poi.metadata.priceLevel) || 0] || 0;
          if (affordableOnly && cost > remaining) continue;
          const distance = haversineKm(prev.latitude, prev.longitude, poi.latitude, poi.longitude);
          const score = affordableOnly
            ? 2 * interestScore(poi, interests) + (1 - Math.min(distance, 5) / 5)
            : -cost - distance;
          if (!best || score > best.score) best = { poi, score, cost, distance };
        }
        return best;
      };
      const best = pick(true) || pick(false);
      if (!best) continue;
      used.add(best.poi.id);
      spent += best.cost;
      prev = best.poi;
      const reasons = [];
      if (interestScore(best.poi, interests)) reasons.push('matches your interests');
      if (best.distance < 1) reasons.push('short walk from previous stop');
      if (w.rainy && best.poi.metadata && best.poi.metadata.indoor) reasons.push('indoor option for rainy weather');
      if (best.cost === 0) reasons.push('free to visit');
      items.push({
        time: slot.time,
        slot: slot.slot,
        place: { id: best.poi.id, name: best.poi.name, category: best.poi.category, latitude: best.poi.latitude, longitude: best.poi.longitude, source: best.poi.source },
        distanceFromPreviousKm: Number(best.distance.toFixed(2)),
        estimatedCostPerPerson: best.cost,
        reason: reasons.join(', ') || 'nearby option',
      });
    }
    if (holiday) notes.push(`${date} is a public holiday (${holiday}): expect crowds and possible closures.`);
    return { day: dayIndex + 1, date, weather: w, holiday, items, estimatedCost: spent * Math.max(1, travellers) };
  });

  const activitiesCost = plan.reduce((s, d) => s + d.estimatedCost, 0);
  if (accommodationCost <= budget && accommodationCost + activitiesCost > budget) {
    notes.push('Not enough budget left for paid activities on some days; the cheapest available options were chosen.');
  }
  return {
    destination: anchor.label,
    hotel: anchor.hotel ? { id: anchor.hotel.id, name: anchor.hotel.name } : null,
    startDate, days, travellers, budget, interests,
    estimatedAccommodationCost: accommodationCost,
    estimatedActivitiesCost: activitiesCost,
    estimatedTotal: accommodationCost + activitiesCost,
    withinBudget: accommodationCost + activitiesCost <= budget,
    plan,
    notes,
    sources: {
      places: [...new Set(pois.map((p) => p.source))].map((s) => (s === 'osm' ? 'OpenStreetMap' : 'seeded demo POIs')).join(', '),
      weather: [...new Set(weather.map((w) => w.source))].join(', '),
      holidays: holidays.source,
    },
  };
}

module.exports = { planTrip };
