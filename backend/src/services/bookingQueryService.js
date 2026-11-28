const { QueryTypes } = require('sequelize');
const { sequelize } = require('../models');

const STATUSES = ['CONFIRMED', 'CANCELLED', 'COMPLETED'];

/**
 * Paginated booking search used by manager booking management (scoped to the manager's hotels)
 * and by admin monitoring (all hotels, `hotelIds` = null). Filters: status, hotel, guest search,
 * check-in date range, and "when": upcoming | in_house | past.
 */
async function listBookings({ hotelIds = null, hotelId, status, search, from, to, when, includeDemo = true, page = 1, pageSize = 25 }) {
  const where = [];
  const r = {};
  if (hotelIds) { where.push('h.id IN (:hotelIds)'); r.hotelIds = hotelIds.length ? hotelIds : [0]; }
  if (hotelId) { where.push('h.id = :hotelId'); r.hotelId = hotelId; }
  if (status && STATUSES.includes(status)) { where.push('b.status = :status'); r.status = status; }
  if (search) { where.push('(u.name ILIKE :search OR u.email ILIKE :search OR CAST(b.id AS TEXT) = :exact)'); r.search = `%${search}%`; r.exact = search; }
  if (from) { where.push('b.check_in >= :from'); r.from = from; }
  if (to) { where.push('b.check_in <= :to'); r.to = to; }
  if (when === 'upcoming') where.push('b.check_in > CURRENT_DATE');
  if (when === 'in_house') where.push('b.check_in <= CURRENT_DATE AND b.check_out > CURRENT_DATE');
  if (when === 'past') where.push('b.check_out <= CURRENT_DATE');
  if (!includeDemo) where.push('b.is_demo = FALSE');
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const base = `FROM bookings b JOIN rooms rm ON rm.id = b.room_id JOIN hotels h ON h.id = rm.hotel_id JOIN users u ON u.id = b.user_id LEFT JOIN users cb ON cb.id = b.cancelled_by ${clause}`;

  const items = await sequelize.query(
    `SELECT b.id, b.check_in, b.check_out, b.guests, b.nightly_price, b.total_price, b.status, b.channel, b.is_demo,
            b.created_at, b.cancelled_at, b.cancellation_reason, b.completed_at, (b.check_out - b.check_in) AS nights,
            h.id AS hotel_id, h.name AS hotel_name, rm.id AS room_id, rm.room_type,
            u.id AS guest_id, u.name AS guest_name, u.email AS guest_email,
            cb.name AS cancelled_by_name, cb.role AS cancelled_by_role
     ${base}
     ORDER BY b.check_in DESC, b.id DESC LIMIT :limit OFFSET :offset`,
    { replacements: { ...r, limit: pageSize, offset: (page - 1) * pageSize }, type: QueryTypes.SELECT },
  );
  const [summary] = await sequelize.query(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE b.status = 'CONFIRMED')::int AS confirmed,
            COUNT(*) FILTER (WHERE b.status = 'CANCELLED')::int AS cancelled,
            COUNT(*) FILTER (WHERE b.status = 'COMPLETED')::int AS completed,
            COALESCE(SUM(b.total_price) FILTER (WHERE b.status <> 'CANCELLED'), 0)::float AS revenue
     ${base}`,
    { replacements: r, type: QueryTypes.SELECT },
  );
  return {
    items: items.map((b) => ({
      id: b.id,
      checkIn: b.check_in,
      checkOut: b.check_out,
      nights: b.nights,
      guests: b.guests,
      nightlyPrice: Number(b.nightly_price),
      totalPrice: Number(b.total_price),
      status: b.status,
      channel: b.channel,
      isDemo: b.is_demo,
      createdAt: b.created_at,
      cancelledAt: b.cancelled_at,
      cancellationReason: b.cancellation_reason,
      cancelledBy: b.cancelled_by_name ? { name: b.cancelled_by_name, role: b.cancelled_by_role } : null,
      completedAt: b.completed_at,
      hotel: { id: b.hotel_id, name: b.hotel_name },
      room: { id: b.room_id, roomType: b.room_type },
      guest: { id: b.guest_id, name: b.guest_name, email: b.guest_email },
    })),
    total: summary.total,
    summary,
    page,
    pageSize,
  };
}

module.exports = { listBookings, STATUSES };
