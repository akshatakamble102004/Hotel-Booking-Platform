const { Op, QueryTypes } = require('sequelize');
const { sequelize, Hotel, Room, AspectScore, GreenScore } = require('../models');
const AppError = require('../utils/AppError');

/**
 * Hotel summaries for search, recommendations and the chatbot: one SQL round-trip that
 * aggregates min/max price, room types, review rating and green score per hotel.
 */
async function listHotelSummaries({ ids, search, area, minPrice, maxPrice, minGreen, sort = 'rating', page = 1, pageSize = 12, includeInactive = false } = {}) {
  const where = [];
  // Listings hidden by an administrator are never shown to travellers.
  if (!includeInactive) where.push('h.is_active = TRUE');
  const repl = {};
  if (ids) { where.push('h.id IN (:ids)'); repl.ids = ids.length ? ids : [0]; }
  if (search) {
    where.push('(h.name ILIKE :search OR h.neighbourhood ILIKE :search OR h.city ILIKE :search OR h.description ILIKE :search)');
    repl.search = `%${search}%`;
  }
  if (area) { where.push('h.neighbourhood ILIKE :area'); repl.area = `%${area}%`; }
  const having = [];
  if (minPrice != null) { having.push('MIN(r.base_price) >= :minPrice'); repl.minPrice = minPrice; }
  if (maxPrice != null) { having.push('MIN(r.base_price) <= :maxPrice'); repl.maxPrice = maxPrice; }
  if (minGreen != null) { where.push('g.score >= :minGreen'); repl.minGreen = minGreen; }

  const order = {
    rating: 'avg_rating DESC NULLS LAST, h.id',
    price_asc: 'min_price ASC NULLS LAST, h.id',
    price_desc: 'min_price DESC NULLS LAST, h.id',
    green: 'green_score DESC NULLS LAST, h.id',
  }[sort] || 'h.id';

  const base = `
    FROM hotels h
    LEFT JOIN rooms r ON r.hotel_id = h.id
    LEFT JOIN green_scores g ON g.hotel_id = h.id
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    GROUP BY h.id, g.score
    ${having.length ? `HAVING ${having.join(' AND ')}` : ''}`;

  const rows = await sequelize.query(
    `SELECT h.id, h.name, h.description, h.neighbourhood, h.city, h.address, h.latitude, h.longitude,
            h.star_rating, h.amenities, h.image_url, h.is_demo, h.is_active,
            MIN(r.base_price) AS min_price, MAX(r.base_price) AS max_price,
            COALESCE(json_agg(DISTINCT r.room_type) FILTER (WHERE r.id IS NOT NULL), '[]') AS room_types,
            MAX(r.capacity) AS max_capacity,
            g.score AS green_score,
            (SELECT ROUND(AVG(rv.rating)::numeric, 2) FROM reviews rv WHERE rv.hotel_id = h.id AND rv.moderation_status <> 'HIDDEN') AS avg_rating,
            (SELECT COUNT(*) FROM reviews rv WHERE rv.hotel_id = h.id) AS review_count
     ${base}
     ORDER BY ${order}
     LIMIT :limit OFFSET :offset`,
    { replacements: { ...repl, limit: pageSize, offset: (page - 1) * pageSize }, type: QueryTypes.SELECT },
  );
  const [{ count }] = await sequelize.query(`SELECT COUNT(*)::int AS count FROM (SELECT h.id ${base}) x`, {
    replacements: repl, type: QueryTypes.SELECT,
  });
  return { items: rows.map(toSummary), total: count, page, pageSize };
}

function toSummary(r) {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    neighbourhood: r.neighbourhood,
    city: r.city,
    address: r.address,
    latitude: r.latitude,
    longitude: r.longitude,
    starRating: r.star_rating,
    amenities: r.amenities,
    imageUrl: r.image_url,
    isDemo: r.is_demo,
    isActive: r.is_active,
    minPrice: r.min_price === null ? null : Number(r.min_price),
    maxPrice: r.max_price === null ? null : Number(r.max_price),
    roomTypes: r.room_types,
    maxCapacity: r.max_capacity,
    greenScore: r.green_score === null ? null : Number(r.green_score),
    avgRating: r.avg_rating === null ? null : Number(r.avg_rating),
    reviewCount: Number(r.review_count),
  };
}

async function getHotelDetails(id, { includeInactive = false } = {}) {
  const hotel = await Hotel.findByPk(id, {
    include: [
      { model: Room, as: 'rooms' },
      { model: AspectScore, as: 'aspectScores' },
      { model: GreenScore, as: 'greenScore' },
    ],
    order: [[{ model: Room, as: 'rooms' }, 'basePrice', 'ASC']],
  });
  if (!hotel || (!hotel.isActive && !includeInactive)) throw AppError.notFound('Hotel not found');
  const [summary] = (await listHotelSummaries({ ids: [hotel.id], pageSize: 1, includeInactive: true })).items;
  return { ...hotel.toJSON(), avgRating: summary ? summary.avgRating : null, reviewCount: summary ? summary.reviewCount : 0 };
}

/** Manager ownership check used by every manager write endpoint. */
async function getOwnedHotel(managerId, hotelId, transaction) {
  const hotel = await Hotel.findOne({ where: { id: hotelId, managerId }, transaction });
  if (!hotel) throw AppError.notFound('Hotel not found');
  return hotel;
}

async function ownedHotelIds(managerId, hotelId) {
  const where = { managerId };
  if (hotelId) where.id = hotelId;
  const hotels = await Hotel.findAll({ where, attributes: ['id'], raw: true });
  return hotels.map((h) => h.id);
}

async function findHotelsByNameMention(text) {
  const hotels = await Hotel.findAll({ where: { isActive: true }, attributes: ['id', 'name'], raw: true });
  const lower = text.toLowerCase();
  return hotels.filter((h) => lower.includes(h.name.toLowerCase())
    || h.name.toLowerCase().split(/\s+/).filter((w) => w.length > 3 && !['hotel', 'resort', 'suites', 'house', 'inn'].includes(w))
      .some((w) => new RegExp(`\\b${w.replace(/[^a-z0-9]/g, '')}\\b`).test(lower)));
}

module.exports = { listHotelSummaries, getHotelDetails, getOwnedHotel, ownedHotelIds, findHotelsByNameMention };
