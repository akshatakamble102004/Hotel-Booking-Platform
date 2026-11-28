const { QueryTypes } = require('sequelize');
const env = require('../config/env');
const { sequelize, GrowthForecast } = require('../models');
const { today, addDays, parseDate, diffDays } = require('../utils/dates');
const inventoryService = require('./inventoryService');
const ml = require('./mlClient');

const select = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Mapping from platform booking channel to the Hotel Booking Demand (D1) schema the models were trained on.
const CHANNEL_TO_D1 = {
  Direct: { market_segment: 'Direct', distribution_channel: 'Direct' },
  OTA: { market_segment: 'Online TA', distribution_channel: 'TA/TO' },
  'Travel Agent': { market_segment: 'Offline TA/TO', distribution_channel: 'TA/TO' },
  Corporate: { market_segment: 'Corporate', distribution_channel: 'Corporate' },
  Group: { market_segment: 'Groups', distribution_channel: 'TA/TO' },
};

/** Safely calls an ML endpoint for a dashboard widget; the widget shows "unavailable" instead of failing the page. */
async function tryMl(fn) {
  try {
    return { available: true, data: await fn() };
  } catch (err) {
    return { available: false, message: err.message };
  }
}

async function getModelMetrics() {
  return tryMl(() => ml.get('/models/metrics'));
}

async function overview(ids) {
  const r = { ids };
  const start = today();
  const [totals] = await select(
    `SELECT COUNT(DISTINCT h.id)::int AS hotels, COUNT(rm.id)::int AS room_types, COALESCE(SUM(rm.total_units),0)::int AS room_units
     FROM hotels h LEFT JOIN rooms rm ON rm.hotel_id = h.id WHERE h.id IN (:ids)`, r);
  const [occ] = await select(
    `SELECT 1 - SUM(c.units_available)::float / NULLIF(SUM(rm.total_units),0) AS occupancy
     FROM room_calendar c JOIN rooms rm ON rm.id = c.room_id
     WHERE rm.hotel_id IN (:ids) AND c.date >= :start AND c.date < :end`, { ...r, start, end: addDays(start, 30) });
  const [stats] = await select(
    `SELECT COUNT(*)::int AS bookings,
            AVG((b.status = 'CANCELLED')::int)::float AS cancellation_rate
     FROM bookings b JOIN rooms rm ON rm.id = b.room_id
     WHERE rm.hotel_id IN (:ids) AND b.check_in >= :from AND b.check_in < :start`, { ...r, start, from: addDays(start, -365) });
  const [adr] = await select(
    `SELECT AVG(b.nightly_price)::float AS adr FROM bookings b JOIN rooms rm ON rm.id = b.room_id
     WHERE rm.hotel_id IN (:ids) AND b.status <> 'CANCELLED' AND b.check_in >= :from AND b.check_in < :start`,
    { ...r, start, from: addDays(start, -90) });
  const monthly = await select(
    `SELECT to_char(date_trunc('month', b.check_in), 'YYYY-MM') AS month,
            COUNT(*)::int AS bookings,
            SUM((b.status = 'CANCELLED')::int)::int AS cancellations,
            COALESCE(SUM(b.total_price) FILTER (WHERE b.status <> 'CANCELLED'), 0)::float AS revenue,
            AVG(b.nightly_price) FILTER (WHERE b.status <> 'CANCELLED')::float AS adr
     FROM bookings b JOIN rooms rm ON rm.id = b.room_id
     WHERE rm.hotel_id IN (:ids) AND b.check_in >= :from AND b.check_in < :to
     GROUP BY 1 ORDER BY 1`, { ...r, from: addDays(start.slice(0, 8) + '01', -365), to: addDays(start, 31) });
  const roomOccupancy = await select(
    `SELECT h.name AS hotel, rm.room_type,
            1 - SUM(c.units_available)::float / NULLIF(SUM(rm.total_units),0) AS occupancy
     FROM room_calendar c JOIN rooms rm ON rm.id = c.room_id JOIN hotels h ON h.id = rm.hotel_id
     WHERE rm.hotel_id IN (:ids) AND c.date >= :start AND c.date < :end
     GROUP BY h.name, rm.room_type ORDER BY h.name, rm.room_type`, { ...r, start, end: addDays(start, 30) });
  const alerts = await inventoryService.alertSummary(ids);
  const demand = await tryMl(() => demandForecast(ids, 4));

  return {
    kpis: {
      totalHotels: totals.hotels,
      totalRoomTypes: totals.room_types,
      totalRoomUnits: totals.room_units,
      occupancyNext30Days: occ.occupancy == null ? null : Number(occ.occupancy.toFixed(4)),
      bookingsLast12Months: stats.bookings,
      cancellationRate: stats.cancellation_rate == null ? null : Number(stats.cancellation_rate.toFixed(4)),
      adrLast90Days: adr.adr == null ? null : Math.round(adr.adr),
      predictedArrivalsNext4Weeks: demand.available ? Math.round(demand.data.forecast.reduce((s, f) => s + f.predicted, 0)) : null,
      inventoryAlerts: alerts.totalAlerts,
    },
    monthly,
    roomOccupancy: roomOccupancy.map((x) => ({ ...x, occupancy: Number((x.occupancy || 0).toFixed(4)) })),
    inventoryAlerts: alerts,
    demandForecast: demand,
    currency: env.currencyCode,
  };
}

/** Turns platform bookings into the D1 feature schema used by the cancellation model. */
async function bookingFeatures(ids, limit) {
  const rows = await select(
    `SELECT b.id, b.check_in, b.check_out, b.guests, b.nightly_price, b.channel, b.created_at, h.name AS hotel, rm.room_type, u.name AS guest,
            (SELECT COUNT(*) FROM bookings p WHERE p.user_id = b.user_id AND p.created_at < b.created_at AND p.status = 'CANCELLED')::int AS prev_cancelled,
            (SELECT COUNT(*) FROM bookings p WHERE p.user_id = b.user_id AND p.created_at < b.created_at AND p.status <> 'CANCELLED')::int AS prev_ok
     FROM bookings b JOIN rooms rm ON rm.id = b.room_id JOIN hotels h ON h.id = rm.hotel_id JOIN users u ON u.id = b.user_id
     WHERE rm.hotel_id IN (:ids) AND b.status = 'CONFIRMED' AND b.check_in >= :start
     ORDER BY b.check_in LIMIT :limit`, { ids, start: today(), limit });
  return rows.map((b) => {
    const d = parseDate(b.check_in);
    let weekend = 0;
    let week = 0;
    for (let x = b.check_in; x < b.check_out; x = addDays(x, 1)) {
      const wd = parseDate(x).getUTCDay();
      if (wd === 0 || wd === 6) weekend += 1; else week += 1;
    }
    const onejan = Date.UTC(d.getUTCFullYear(), 0, 1);
    const channel = CHANNEL_TO_D1[b.channel] || CHANNEL_TO_D1.Direct;
    return {
      booking: { id: b.id, hotel: b.hotel, roomType: b.room_type, guest: b.guest, checkIn: b.check_in, checkOut: b.check_out, channel: b.channel },
      features: {
        hotel: 'City Hotel',
        lead_time: Math.max(0, diffDays(new Date(b.created_at).toISOString().slice(0, 10), b.check_in)),
        arrival_date_month: MONTHS[d.getUTCMonth()],
        arrival_date_week_number: Math.ceil(((d - onejan) / 86400000 + 1) / 7),
        arrival_date_day_of_month: d.getUTCDate(),
        stays_in_weekend_nights: weekend,
        stays_in_week_nights: week,
        adults: b.guests,
        children: 0,
        babies: 0,
        meal: 'BB',
        ...channel,
        is_repeated_guest: b.prev_ok > 0 ? 1 : 0,
        previous_cancellations: b.prev_cancelled,
        previous_bookings_not_canceled: b.prev_ok,
        reserved_room_type: 'A',
        booking_changes: 0,
        deposit_type: 'No Deposit',
        days_in_waiting_list: 0,
        customer_type: 'Transient',
        adr: Number((b.nightly_price * env.eurPerCurrencyUnit).toFixed(2)),
        required_car_parking_spaces: 0,
        total_of_special_requests: 0,
      },
    };
  });
}

async function cancellation(ids) {
  const r = { ids, from: addDays(today(), -730), start: today() };
  const [summary] = await select(
    `SELECT COUNT(*)::int AS total, SUM((b.status='CANCELLED')::int)::int AS cancelled
     FROM bookings b JOIN rooms rm ON rm.id = b.room_id WHERE rm.hotel_id IN (:ids) AND b.check_in >= :from AND b.check_in < :start`, r);
  const monthly = await select(
    `SELECT to_char(date_trunc('month', b.check_in), 'YYYY-MM') AS month, COUNT(*)::int AS total,
            SUM((b.status='CANCELLED')::int)::int AS cancelled, AVG((b.status='CANCELLED')::int)::float AS rate
     FROM bookings b JOIN rooms rm ON rm.id = b.room_id WHERE rm.hotel_id IN (:ids) AND b.check_in >= :from AND b.check_in < :start
     GROUP BY 1 ORDER BY 1`, r);
  const channels = await select(
    `SELECT b.channel, COUNT(*)::int AS total, SUM((b.status='CANCELLED')::int)::int AS cancelled, AVG((b.status='CANCELLED')::int)::float AS rate
     FROM bookings b JOIN rooms rm ON rm.id = b.room_id WHERE rm.hotel_id IN (:ids) AND b.check_in >= :from AND b.check_in < :start
     GROUP BY b.channel ORDER BY total DESC`, r);

  const upcoming = await bookingFeatures(ids, 25);
  const predictions = upcoming.length
    ? await tryMl(async () => {
      const res = await ml.post('/predict/cancellation', { bookings: upcoming.map((u) => u.features) });
      return { model: res.model, modelVersion: res.model_version, items: upcoming.map((u, i) => ({ ...u.booking, ...res.predictions[i] })) };
    })
    : { available: true, data: { items: [] } };
  const metrics = await getModelMetrics();

  return {
    summary: { ...summary, rate: summary.total ? summary.cancelled / summary.total : null },
    monthly,
    channels,
    upcomingRisk: predictions,
    modelEvaluation: metrics.available ? metrics.data.cancellation : null,
    mlAvailable: metrics.available,
  };
}

async function adr(ids) {
  const start = today();
  const monthly = await select(
    `SELECT to_char(date_trunc('month', b.check_in), 'YYYY-MM') AS month, AVG(b.nightly_price)::float AS adr, COUNT(*)::int AS bookings
     FROM bookings b JOIN rooms rm ON rm.id = b.room_id
     WHERE rm.hotel_id IN (:ids) AND b.status <> 'CANCELLED' AND b.check_in >= :from AND b.check_in < :start
     GROUP BY 1 ORDER BY 1`, { ids, from: addDays(start, -730), start });
  const [current] = await select(
    `SELECT AVG(b.nightly_price)::float AS adr FROM bookings b JOIN rooms rm ON rm.id = b.room_id
     WHERE rm.hotel_id IN (:ids) AND b.status <> 'CANCELLED' AND b.check_in >= :from AND b.check_in < :start`,
    { ids, from: addDays(start, -30), start });

  // Forecast: the ADR model (trained on D1, EUR) gives a month-of-year seasonal index;
  // it is transferred to this portfolio by scaling the trailing-12-month platform ADR.
  const forecast = await tryMl(async () => {
    const months = [1, 2, 3].map((k) => {
      const d = parseDate(start);
      return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + k, 1)).toISOString().slice(0, 7);
    });
    const res = await ml.post('/predict/adr/seasonal-index', { months: months.map((m) => Number(m.slice(5, 7))), hotel: 'City Hotel' });
    const last12 = monthly.slice(-12);
    const base = last12.length ? last12.reduce((s, m) => s + m.adr * m.bookings, 0) / last12.reduce((s, m) => s + m.bookings, 0) : null;
    return {
      method: 'Seasonal index from the D1 ADR model applied to the trailing 12-month platform ADR',
      model: res.model,
      items: months.map((m, i) => ({ month: m, seasonalIndex: res.indices[i], predictedAdr: base == null ? null : Math.round(base * res.indices[i]) })),
    };
  });
  const metrics = await getModelMetrics();
  return {
    currentAdr: current.adr == null ? null : Math.round(current.adr),
    monthly: monthly.map((m) => ({ ...m, adr: Math.round(m.adr) })),
    forecast,
    modelEvaluation: metrics.available ? metrics.data.adr : null,
    currency: env.currencyCode,
  };
}

async function weeklyArrivals(ids, weeks = 104) {
  const start = today();
  return select(
    `SELECT to_char(date_trunc('week', b.check_in), 'YYYY-MM-DD') AS week_start, COUNT(*)::int AS arrivals
     FROM bookings b JOIN rooms rm ON rm.id = b.room_id
     WHERE rm.hotel_id IN (:ids) AND b.status <> 'CANCELLED' AND b.check_in >= :from AND b.check_in < date_trunc('week', :start::date)
     GROUP BY 1 ORDER BY 1`, { ids, from: addDays(start, -7 * weeks), start });
}

async function demandForecast(ids, horizon = 12) {
  const history = await weeklyArrivals(ids);
  if (history.length < 8) throw new Error('Not enough booking history for a forecast (need at least 8 weeks)');
  const res = await ml.post('/predict/demand', { history, horizon });
  return { history, forecast: res.forecast, model: res.model, method: res.method };
}

async function demand(ids) {
  const forecast = await tryMl(() => demandForecast(ids, 12));
  const history = forecast.available ? forecast.data.history : await weeklyArrivals(ids);
  const metrics = await getModelMetrics();
  return { history, forecast, modelEvaluation: metrics.available ? metrics.data.demand : null };
}

async function predictCancellation(userId, input) {
  const res = await ml.post('/predict/cancellation', { bookings: [input] });
  ml.logPrediction('cancellation', res.model_version, userId, input, res.predictions[0]);
  return { model: res.model, modelVersion: res.model_version, ...res.predictions[0] };
}

async function predictAdr(userId, input) {
  const res = await ml.post('/predict/adr', { items: [input] });
  ml.logPrediction('adr', res.model_version, userId, input, res.predictions[0]);
  return { model: res.model, modelVersion: res.model_version, currency: res.currency, ...res.predictions[0] };
}

async function growth() {
  const rows = await GrowthForecast.findAll({ order: [['period', 'DESC'], ['rank', 'ASC']] });
  const latest = rows.length ? rows[0].period : null;
  return { period: latest, items: rows.filter((r) => r.period === latest) };
}

module.exports = { overview, cancellation, adr, demand, predictCancellation, predictAdr, growth, getModelMetrics };
