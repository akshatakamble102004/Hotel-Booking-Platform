const { Hotel, Review, GreenScore } = require('../models');
const poiService = require('./poiService');
const ml = require('./mlClient');

// Words that signal sustainability content in a review (for the review-evidence component).
const ECO_PATTERN = /\b(eco|green|sustainab\w*|recycl\w*|solar|refill\w*|plastic[- ]free|energy[- ]saving|towel reuse|water[- ]saving|organic|carbon)\b/i;

async function buildInputs(hotel) {
  const pois = await poiService.findNearby({ latitude: hotel.latitude, longitude: hotel.longitude, radiusKm: 2, limit: 2000 });
  const nearest = (cat) => {
    const p = pois.find((x) => x.category === cat);
    return p ? p.distanceKm : null;
  };
  const within1km = pois.filter((p) => p.distanceKm <= 1).length;
  const reviews = await Review.findAll({ where: { hotelId: hotel.id }, attributes: ['text', 'sentiment', 'rating'] });
  const ecoReviews = reviews.filter((r) => ECO_PATTERN.test(r.text));
  return {
    id: String(hotel.id),
    green_information: hotel.greenInformation || {},
    amenities: hotel.amenities || [],
    transit_distance_km: nearest('transport'),
    park_distance_km: nearest('park'),
    pois_within_1km: within1km,
    review_count: reviews.length,
    eco_mentions: ecoReviews.length,
    eco_positive_mentions: ecoReviews.filter((r) => (r.sentiment ? r.sentiment === 'Positive' : r.rating >= 4)).length,
  };
}

/** Recomputes the transparent Green Score (batch job / after hotel edits) and stores the breakdown. */
async function recomputeGreenScores(hotelIds) {
  const hotels = await Hotel.findAll(hotelIds ? { where: { id: hotelIds } } : {});
  if (!hotels.length) return 0;
  const inputs = await Promise.all(hotels.map(buildInputs));
  const res = await ml.post('/green/score', { hotels: inputs });
  for (const s of res.scores) {
    await GreenScore.upsert({
      hotelId: Number(s.id),
      score: s.score,
      componentValues: { components: s.components, inputs: inputs.find((i) => i.id === s.id), method: res.method },
      updatedAt: new Date(),
    });
  }
  return res.scores.length;
}

module.exports = { recomputeGreenScores };
