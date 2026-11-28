const { QueryTypes } = require('sequelize');
const { sequelize } = require('../models');
const AppError = require('../utils/AppError');
const { today, addDays } = require('../utils/dates');

const CALENDAR_HORIZON_DAYS = 365;

/** Creates missing calendar rows for [from, to) with full availability. Existing rows are untouched. */
async function ensureCalendar(roomId, from, to, transaction) {
  await sequelize.query(
    `INSERT INTO room_calendar (room_id, date, units_available)
     SELECT r.id, d::date, r.total_units
     FROM rooms r, generate_series(:from::date, :to::date - 1, interval '1 day') d
     WHERE r.id = :roomId
     ON CONFLICT (room_id, date) DO NOTHING`,
    { replacements: { roomId, from, to }, transaction },
  );
}

async function initialiseRoomCalendar(roomId, transaction) {
  const start = today();
  await ensureCalendar(roomId, start, addDays(start, CALENDAR_HORIZON_DAYS), transaction);
}

/**
 * Applies a change in a room type's total units to every future night.
 * Reducing units below what is already booked on any night is rejected.
 */
async function applyUnitChange(roomId, delta, transaction) {
  if (delta === 0) return;
  const start = today();
  if (delta < 0) {
    const [row] = await sequelize.query(
      `SELECT MIN(units_available) AS min_units FROM room_calendar
       WHERE room_id = :roomId AND date >= :start`,
      { replacements: { roomId, start }, type: QueryTypes.SELECT, transaction },
    );
    if (row.min_units !== null && row.min_units + delta < 0) {
      throw AppError.conflict('Cannot reduce units below the number already booked on some future nights');
    }
  }
  await sequelize.query(
    `UPDATE room_calendar SET units_available = units_available + :delta
     WHERE room_id = :roomId AND date >= :start`,
    { replacements: { roomId, delta, start }, transaction },
  );
}

/** Per-night availability for a stay (for display; the booking transaction re-checks with locks). */
async function getAvailability(roomId, checkIn, checkOut) {
  await ensureCalendar(roomId, checkIn, checkOut);
  return sequelize.query(
    `SELECT date, units_available, price FROM room_calendar
     WHERE room_id = :roomId AND date >= :checkIn AND date < :checkOut ORDER BY date`,
    { replacements: { roomId, checkIn, checkOut }, type: QueryTypes.SELECT },
  );
}

/** Hotel-wide occupancy per night: share of all room units already sold. Feeds the demand state. */
async function getHotelOccupancy(hotelId, checkIn, checkOut) {
  const rows = await sequelize.query(
    `SELECT c.date, 1 - SUM(c.units_available)::float / NULLIF(SUM(r.total_units), 0) AS occupancy
     FROM room_calendar c JOIN rooms r ON r.id = c.room_id
     WHERE r.hotel_id = :hotelId AND c.date >= :checkIn AND c.date < :checkOut
     GROUP BY c.date`,
    { replacements: { hotelId, checkIn, checkOut }, type: QueryTypes.SELECT },
  );
  return Object.fromEntries(rows.map((r) => [r.date, Math.max(0, Number(r.occupancy) || 0)]));
}

module.exports = {
  CALENDAR_HORIZON_DAYS,
  ensureCalendar,
  initialiseRoomCalendar,
  applyUnitChange,
  getAvailability,
  getHotelOccupancy,
};
