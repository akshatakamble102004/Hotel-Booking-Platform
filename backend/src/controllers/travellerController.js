const { Op } = require('sequelize');
const { TravellerPreference, Favourite, Booking, Room, Hotel } = require('../models');
const AppError = require('../utils/AppError');
const { today } = require('../utils/dates');
const hotelService = require('../services/hotelService');
const recommendationService = require('../services/recommendationService');
const plannerService = require('../services/plannerService');
const bookingService = require('../services/bookingService');

const PREFERENCE_FIELDS = ['budgetMin', 'budgetMax', 'preferredArea', 'roomType', 'facilities', 'aspectWeights', 'interests', 'travellers', 'tripDuration'];

async function getPreferences(req, res) {
  const prefs = await TravellerPreference.findOne({ where: { userId: req.user.id } });
  res.json({ success: true, data: prefs });
}

async function updatePreferences(req, res) {
  const values = {};
  PREFERENCE_FIELDS.forEach((f) => { if (req.body[f] !== undefined) values[f] = req.body[f]; });
  if (values.budgetMin != null && values.budgetMax != null && Number(values.budgetMin) > Number(values.budgetMax)) {
    throw AppError.badRequest('Minimum budget cannot exceed maximum budget');
  }
  const [prefs] = await TravellerPreference.upsert({ ...values, userId: req.user.id, updatedAt: new Date() }, { returning: true });
  res.json({ success: true, data: prefs });
}

async function recommendations(req, res) {
  const data = await recommendationService.recommendForUser(req.user, { limit: Number(req.query.limit) || 10, area: req.query.area });
  res.json({ success: true, data });
}

async function planTrip(req, res) {
  const data = await plannerService.planTrip(req.body);
  res.json({ success: true, data });
}

async function listFavourites(req, res) {
  const favs = await Favourite.findAll({ where: { userId: req.user.id }, attributes: ['hotelId'], raw: true });
  const { items } = await hotelService.listHotelSummaries({ ids: favs.map((f) => f.hotelId), pageSize: 100 });
  res.json({ success: true, data: items });
}

async function addFavourite(req, res) {
  const hotel = await Hotel.findOne({ where: { id: req.params.hotelId, isActive: true } });
  if (!hotel) throw AppError.notFound('Hotel not found');
  await Favourite.findOrCreate({ where: { userId: req.user.id, hotelId: hotel.id } });
  res.status(201).json({ success: true, data: { hotelId: hotel.id } });
}

async function removeFavourite(req, res) {
  await Favourite.destroy({ where: { userId: req.user.id, hotelId: req.params.hotelId } });
  res.json({ success: true, data: { hotelId: Number(req.params.hotelId) } });
}

/** Everything the traveller dashboard needs in one call. Recommendation failures degrade gracefully. */
async function dashboard(req, res) {
  const upcoming = await Booking.findOne({
    where: { userId: req.user.id, status: 'CONFIRMED', checkIn: { [Op.gte]: today() } },
    include: [{ model: Room, as: 'room', include: [{ model: Hotel, as: 'hotel' }] }],
    order: [['checkIn', 'ASC']],
  });
  const recent = await bookingService.listBookingsForUser(req.user, { pageSize: 5 });
  const favs = await Favourite.findAll({ where: { userId: req.user.id }, attributes: ['hotelId'], raw: true });
  const favourites = (await hotelService.listHotelSummaries({ ids: favs.map((f) => f.hotelId), pageSize: 6 })).items;
  const greenest = (await hotelService.listHotelSummaries({ sort: 'green', pageSize: 3 })).items;
  let recommended = { items: [], error: null };
  try {
    const r = await recommendationService.recommendForUser(req.user, { limit: 4 });
    recommended = { items: r.items, coldStart: r.coldStart, error: null };
  } catch (err) {
    recommended.error = err.message;
  }
  res.json({ success: true, data: { upcoming, recent: recent.items, favourites, greenest, recommended } });
}

module.exports = { getPreferences, updatePreferences, recommendations, planTrip, listFavourites, addFavourite, removeFavourite, dashboard };
