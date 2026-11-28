const { Hotel, Room } = require('../models');
const AppError = require('../utils/AppError');
const hotelService = require('../services/hotelService');
const poiService = require('../services/poiService');
const pricingService = require('../services/pricingService');
const reviewService = require('../services/reviewService');

const num = (v) => (v === undefined || v === '' ? undefined : Number(v));

async function list(req, res) {
  const { search, area, sort } = req.query;
  const data = await hotelService.listHotelSummaries({
    search, area, sort,
    minPrice: num(req.query.minPrice),
    maxPrice: num(req.query.maxPrice),
    minGreen: num(req.query.minGreen),
    page: num(req.query.page) || 1,
    pageSize: Math.min(num(req.query.pageSize) || 12, 50),
  });
  res.json({ success: true, data });
}

async function details(req, res) {
  res.json({ success: true, data: await hotelService.getHotelDetails(req.params.id) });
}

async function nearby(req, res) {
  const hotel = await Hotel.findOne({ where: { id: req.params.id, isActive: true } });
  if (!hotel) throw AppError.notFound('Hotel not found');
  const radiusKm = Math.min(Math.max(num(req.query.radius) || 1, 0.1), 5);
  const items = await poiService.findNearby({
    latitude: hotel.latitude, longitude: hotel.longitude, category: req.query.category || 'all', radiusKm,
  });
  res.json({
    success: true,
    data: { hotel: { id: hotel.id, name: hotel.name, latitude: hotel.latitude, longitude: hotel.longitude }, radiusKm, categories: poiService.CATEGORIES, items },
  });
}

async function rooms(req, res) {
  const hotel = await Hotel.findOne({ where: { id: req.params.id, isActive: true } });
  if (!hotel) throw AppError.notFound('Hotel not found');
  const items = await Room.findAll({ where: { hotelId: hotel.id }, order: [['basePrice', 'ASC']] });
  res.json({ success: true, data: items });
}

async function quote(req, res) {
  const data = await pricingService.quote({
    hotelId: Number(req.params.id),
    roomId: Number(req.params.roomId),
    checkIn: req.query.checkIn,
    checkOut: req.query.checkOut,
    guests: Number(req.query.guests || 1),
    userId: req.user.id,
  });
  res.json({ success: true, data });
}

async function reviews(req, res) {
  const hotel = await Hotel.findOne({ where: { id: req.params.id, isActive: true } });
  if (!hotel) throw AppError.notFound('Hotel not found');
  const data = await reviewService.listHotelReviews(hotel.id, { page: num(req.query.page) || 1, pageSize: Math.min(num(req.query.pageSize) || 10, 50) });
  res.json({ success: true, data });
}

async function submitReview(req, res) {
  const hotel = await Hotel.findOne({ where: { id: req.params.id, isActive: true } });
  if (!hotel) throw AppError.notFound('Hotel not found');
  const review = await reviewService.submitReview(req.user, hotel.id, req.body);
  res.status(201).json({ success: true, data: review });
}

module.exports = { list, details, nearby, rooms, quote, reviews, submitReview };
