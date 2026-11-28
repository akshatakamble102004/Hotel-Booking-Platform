const { Op, QueryTypes } = require('sequelize');
const { sequelize, User, Hotel, ActivityLog } = require('../models');
const AppError = require('../utils/AppError');
const { today, addDays } = require('../utils/dates');

const select = (sql, replacements = {}) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

async function listUsers({ role, search, status, page = 1, pageSize = 25 }) {
  const where = {};
  if (role && role !== 'ALL') where.role = role;
  if (status === 'ACTIVE') where.isActive = true;
  if (status === 'SUSPENDED') where.isActive = false;
  if (search) where[Op.or] = [{ name: { [Op.iLike]: `%${search}%` } }, { email: { [Op.iLike]: `%${search}%` } }];
  const { rows, count } = await User.findAndCountAll({
    where,
    attributes: ['id', 'name', 'email', 'role', 'managerStatus', 'phone', 'isActive', 'isDemo', 'createdAt'],
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  const ids = rows.map((u) => u.id);
  const bookingCounts = ids.length ? await select(
    'SELECT user_id, COUNT(*)::int AS n FROM bookings WHERE user_id IN (:ids) GROUP BY user_id', { ids },
  ) : [];
  const byUser = Object.fromEntries(bookingCounts.map((b) => [b.user_id, b.n]));
  const roleCounts = await select('SELECT role, COUNT(*)::int AS n FROM users GROUP BY role');
  return {
    items: rows.map((u) => ({ ...u.toJSON(), bookings: byUser[u.id] || 0 })),
    total: count,
    page,
    pageSize,
    roleCounts: Object.fromEntries(roleCounts.map((r) => [r.role, r.n])),
  };
}

/** Managers with KYC state, latest request and portfolio size. */
async function listManagers({ status, search }) {
  const r = {};
  const where = ["u.role = 'MANAGER'"];
  if (status && status !== 'ALL') { where.push('u.manager_status = :status'); r.status = status; }
  if (search) { where.push('(u.name ILIKE :search OR u.email ILIKE :search)'); r.search = `%${search}%`; }
  return select(
    `SELECT u.id, u.name, u.email, u.phone, u.manager_status AS "managerStatus", u.is_active AS "isActive", u.is_demo AS "isDemo",
            u.created_at AS "createdAt",
            (SELECT COUNT(*)::int FROM hotels h WHERE h.manager_id = u.id) AS hotels,
            (SELECT COUNT(*)::int FROM rooms rm JOIN hotels h ON h.id = rm.hotel_id WHERE h.manager_id = u.id) AS "roomTypes",
            (SELECT json_build_object('id', k.id, 'status', k.status, 'businessName', k.business_name, 'createdAt', k.created_at,
                                      'reviewedAt', k.reviewed_at, 'reviewReason', k.review_reason)
             FROM kyc_requests k WHERE k.manager_id = u.id ORDER BY k.created_at DESC LIMIT 1) AS "latestKyc"
     FROM users u WHERE ${where.join(' AND ')} ORDER BY u.created_at DESC`, r,
  );
}

async function setUserActive(admin, id, isActive) {
  const user = await User.findByPk(id);
  if (!user) throw AppError.notFound('User not found');
  if (user.id === admin.id) throw AppError.badRequest('You cannot suspend your own account');
  if (user.role === 'ADMIN' && !isActive) throw AppError.badRequest('Administrator accounts cannot be suspended here');
  await user.update({ isActive });
  return user.toSafeJSON();
}

async function listHotels({ search, status, page = 1, pageSize = 25 }) {
  const r = { limit: pageSize, offset: (page - 1) * pageSize };
  const where = [];
  if (search) { where.push('(h.name ILIKE :search OR h.neighbourhood ILIKE :search OR h.city ILIKE :search OR u.name ILIKE :search)'); r.search = `%${search}%`; }
  if (status === 'ACTIVE') where.push('h.is_active = TRUE');
  if (status === 'HIDDEN') where.push('h.is_active = FALSE');
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const items = await select(
    `SELECT h.id, h.name, h.neighbourhood, h.city, h.star_rating AS "starRating", h.is_active AS "isActive", h.is_demo AS "isDemo",
            h.created_at AS "createdAt", u.id AS "managerId", u.name AS "managerName", u.email AS "managerEmail",
            (SELECT COUNT(*)::int FROM rooms rm WHERE rm.hotel_id = h.id) AS "roomTypes",
            (SELECT COALESCE(SUM(total_units), 0)::int FROM rooms rm WHERE rm.hotel_id = h.id) AS units,
            (SELECT COUNT(*)::int FROM bookings b JOIN rooms rm ON rm.id = b.room_id WHERE rm.hotel_id = h.id) AS bookings,
            (SELECT ROUND(AVG(rating)::numeric, 2)::float FROM reviews rv WHERE rv.hotel_id = h.id) AS "avgRating",
            (SELECT score::float FROM green_scores g WHERE g.hotel_id = h.id) AS "greenScore"
     FROM hotels h JOIN users u ON u.id = h.manager_id ${clause}
     ORDER BY h.created_at DESC, h.id DESC LIMIT :limit OFFSET :offset`, r,
  );
  const [{ count }] = await select(`SELECT COUNT(*)::int AS count FROM hotels h JOIN users u ON u.id = h.manager_id ${clause}`, r);
  return { items, total: count, page, pageSize };
}

async function setHotelActive(id, isActive) {
  const hotel = await Hotel.findByPk(id);
  if (!hotel) throw AppError.notFound('Hotel not found');
  await hotel.update({ isActive });
  return { id: hotel.id, name: hotel.name, isActive: hotel.isActive };
}

/** System-wide KPIs and 12-month trends computed from PostgreSQL. */
async function analytics() {
  const start = today();
  const [users] = await select(`SELECT
      COUNT(*) FILTER (WHERE role = 'TRAVELLER')::int AS travellers,
      COUNT(*) FILTER (WHERE role = 'MANAGER')::int AS managers,
      COUNT(*) FILTER (WHERE role = 'ADMIN')::int AS admins,
      COUNT(*) FILTER (WHERE NOT is_active)::int AS suspended,
      COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::int AS "newLast30Days"
    FROM users`);
  const [kyc] = await select(`SELECT
      COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending,
      COUNT(*) FILTER (WHERE status = 'APPROVED')::int AS approved,
      COUNT(*) FILTER (WHERE status = 'REJECTED')::int AS rejected FROM kyc_requests`);
  const [hotels] = await select(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE is_active)::int AS active,
      (SELECT COUNT(*)::int FROM rooms) AS "roomTypes", (SELECT COALESCE(SUM(total_units),0)::int FROM rooms) AS units FROM hotels`);
  const [bookings] = await select(`SELECT COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status = 'CONFIRMED' AND check_in >= :start)::int AS upcoming,
      AVG((status = 'CANCELLED')::int)::float AS "cancellationRate",
      COALESCE(SUM(total_price) FILTER (WHERE status <> 'CANCELLED' AND check_in >= :yearAgo AND check_in < :start), 0)::float AS "revenueLast12Months",
      COUNT(*) FILTER (WHERE NOT is_demo)::int AS "madeOnPlatform"
    FROM bookings`, { start, yearAgo: addDays(start, -365) });
  const monthly = await select(`SELECT to_char(date_trunc('month', check_in), 'YYYY-MM') AS month, COUNT(*)::int AS bookings,
      SUM((status = 'CANCELLED')::int)::int AS cancellations,
      COALESCE(SUM(total_price) FILTER (WHERE status <> 'CANCELLED'), 0)::float AS revenue
    FROM bookings WHERE check_in >= :from AND check_in < :to GROUP BY 1 ORDER BY 1`,
  { from: `${addDays(start, -365).slice(0, 7)}-01`, to: addDays(start, 31) });
  const signups = await select(`SELECT to_char(date_trunc('month', created_at), 'YYYY-MM') AS month,
      COUNT(*) FILTER (WHERE role = 'TRAVELLER')::int AS travellers, COUNT(*) FILTER (WHERE role = 'MANAGER')::int AS managers
    FROM users WHERE created_at >= NOW() - INTERVAL '12 months' GROUP BY 1 ORDER BY 1`);
  const topHotels = await select(`SELECT h.id, h.name, COUNT(b.id)::int AS bookings,
      COALESCE(SUM(b.total_price) FILTER (WHERE b.status <> 'CANCELLED'), 0)::float AS revenue
    FROM hotels h JOIN rooms rm ON rm.hotel_id = h.id JOIN bookings b ON b.room_id = rm.id
    WHERE b.check_in >= :yearAgo GROUP BY h.id ORDER BY revenue DESC LIMIT 8`, { yearAgo: addDays(start, -365) });
  const [reviews] = await select(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE moderation_status = 'FLAGGED')::int AS flagged FROM reviews`);
  return { users, kyc, hotels, bookings, reviews, monthly, signups, topHotels };
}

async function listActivity({ action, page = 1, pageSize = 50 }) {
  const where = action ? { action } : {};
  const { rows, count } = await ActivityLog.findAndCountAll({
    where,
    include: [{ model: User, as: 'actor', attributes: ['id', 'name', 'email', 'role'] }],
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  const actions = await select('SELECT DISTINCT action FROM activity_log ORDER BY action');
  return { items: rows, total: count, page, pageSize, actions: actions.map((a) => a.action) };
}

module.exports = { listUsers, listManagers, setUserActive, listHotels, setHotelActive, analytics, listActivity };
