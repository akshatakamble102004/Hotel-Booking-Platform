const { Op } = require('sequelize');
const { TravellerPreference, Review, AspectScore } = require('../models');
const hotelService = require('./hotelService');
const ml = require('./mlClient');

/**
 * Hybrid recommendation. The backend gathers the data (preferences, hotel profiles,
 * aspect scores, the user-item rating matrix) and the ML service computes
 *   score = wc * content (TF-IDF cosine) + wf * collaborative (item-item CF) + wa * aspect
 * with the weights re-balanced for cold-start users.
 */
async function recommendForUser(user, { limit = 10, area } = {}) {
  const prefs = await TravellerPreference.findOne({ where: { userId: user.id } });
  const { items: hotels } = await hotelService.listHotelSummaries({ area, pageSize: 500 });
  if (!hotels.length) return { items: [], coldStart: true, weights: null };

  const aspects = await AspectScore.findAll({ where: { hotelId: { [Op.in]: hotels.map((h) => h.id) } }, raw: true });
  const ratings = await Review.findAll({
    where: { userId: { [Op.ne]: null }, moderationStatus: { [Op.ne]: 'HIDDEN' } },
    attributes: ['userId', 'hotelId', 'rating'],
    raw: true,
  });

  const payload = {
    user_id: String(user.id),
    preferences: prefs ? {
      budget_min: prefs.budgetMin, budget_max: prefs.budgetMax, preferred_area: prefs.preferredArea,
      room_type: prefs.roomType, facilities: prefs.facilities, aspect_weights: prefs.aspectWeights,
      interests: prefs.interests, travellers: prefs.travellers,
    } : {},
    hotels: hotels.map((h) => ({
      id: String(h.id), name: h.name, description: h.description, neighbourhood: h.neighbourhood,
      amenities: h.amenities, room_types: h.roomTypes, min_price: h.minPrice, max_price: h.maxPrice,
      max_capacity: h.maxCapacity, star_rating: h.starRating, avg_rating: h.avgRating, green_score: h.greenScore,
      aspect_scores: Object.fromEntries(aspects.filter((a) => a.hotel_id === h.id || a.hotelId === h.id).map((a) => [a.aspect, Number(a.score)])),
    })),
    ratings: ratings.map((r) => ({ user_id: String(r.userId), hotel_id: String(r.hotelId), rating: r.rating })),
    top_k: limit,
  };
  const res = await ml.post('/recommend', payload);
  const byId = Object.fromEntries(hotels.map((h) => [String(h.id), h]));
  const items = res.recommendations.map((r) => ({
    hotelId: Number(r.hotel_id),
    hotelName: byId[r.hotel_id].name,
    score: r.score,
    contentScore: r.content_score,
    collaborativeScore: r.collaborative_score,
    aspectScore: r.aspect_score,
    reasons: r.reasons,
    matchedAmenities: r.matched_amenities,
    hotel: byId[r.hotel_id],
  }));
  ml.logPrediction('hybrid_recommender', res.model_version, user.id, { userId: user.id, hotels: hotels.length }, { top: items.slice(0, 5).map((i) => i.hotelId), weights: res.weights });
  return { items, coldStart: res.cold_start, weights: res.weights, hasPreferences: Boolean(prefs) };
}

module.exports = { recommendForUser };
