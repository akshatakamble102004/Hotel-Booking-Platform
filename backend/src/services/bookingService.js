const { QueryTypes, Transaction } = require('sequelize');
const { sequelize, Booking, BookingNight, Room, Hotel, User } = require('../models');
const AppError = require('../utils/AppError');
const { nightsBetween, today } = require('../utils/dates');
const pricingService = require('./pricingService');
const calendarService = require('./calendarService');
const activity = require('./activityService');
const bookingNotifications = require('./bookingNotifications');

/**
 * Confirms a booking from a signed quote. Double-booking is prevented in the database:
 *   1. BEGIN
 *   2. SELECT ... FOR UPDATE locks every room_calendar row of the stay (ordered by date,
 *      so concurrent transactions lock in the same order and cannot deadlock)
 *   3. availability is re-checked on the locked rows; if any night is sold out -> ROLLBACK
 *   4. units_available is decremented, booking + per-night prices are inserted
 *   5. COMMIT
 * A competing transaction for the same nights blocks at step 2 until this one finishes and
 * then sees the decremented inventory. The CHECK (units_available >= 0) is a final safeguard.
 */
/**
 * A traveller may hold only one active booking per hotel. The bookings table allows only
 * CONFIRMED, CANCELLED and COMPLETED (migration 001), so CONFIRMED is the active status.
 * CANCELLED and COMPLETED release the hotel for a new booking.
 */
const ACTIVE_BOOKING_STATUSES = ['CONFIRMED'];

const activeBookingInclude = (hotelId) => [{
  model: Room, as: 'room', attributes: ['id', 'roomType', 'hotelId'], required: true, where: { hotelId },
}];

function describeActive(b) {
  return { id: b.id, checkIn: b.checkIn, checkOut: b.checkOut, status: b.status, roomType: b.room ? b.room.roomType : null };
}

/** The traveller's active booking at a hotel, or null. Used by the hotel page and by the booking check. */
async function findActiveBookingAtHotel(userId, hotelId, transaction) {
  const b = await Booking.findOne({
    where: { userId, status: ACTIVE_BOOKING_STATUSES },
    include: activeBookingInclude(hotelId),
    order: [['checkIn', 'ASC']],
    transaction,
  });
  return b ? describeActive(b) : null;
}

async function activeBookingForHotelPage(user, hotelId) {
  return findActiveBookingAtHotel(user.id, hotelId);
}

async function createBooking(user, { quoteToken, channel = 'Direct' }) {
  const q = pricingService.verifyQuoteToken(quoteToken, user.id);
  if (q.checkIn < today()) throw AppError.badRequest('Check-in date cannot be in the past');
  const nights = nightsBetween(q.checkIn, q.checkOut);
  await calendarService.ensureCalendar(q.roomId, q.checkIn, q.checkOut);

  const booking = await sequelize.transaction(
    { isolationLevel: Transaction.ISOLATION_LEVELS.READ_COMMITTED },
    async (t) => {
      // Serialises this traveller's booking requests, so two simultaneous requests cannot both pass the check below.
      await User.findByPk(user.id, { transaction: t, lock: t.LOCK.UPDATE });

      // One active booking per traveller per hotel. The hotel comes from the signed quote, never from the request body.
      const room = await Room.findByPk(q.roomId, { attributes: ['hotelId'], transaction: t });
      const active = await findActiveBookingAtHotel(user.id, room.hotelId, t);
      if (active) {
        const err = AppError.conflict('You already have an active booking at this hotel. You can book again after it is completed or cancelled.');
        err.code = 'ACTIVE_BOOKING_EXISTS';
        err.extra = { activeBooking: active };
        throw err;
      }

      const rows = await sequelize.query(
        `SELECT id, date, units_available FROM room_calendar
         WHERE room_id = :roomId AND date >= :checkIn AND date < :checkOut
         ORDER BY date FOR UPDATE`,
        { replacements: q, type: QueryTypes.SELECT, transaction: t },
      );
      if (rows.length !== nights.length || rows.some((r) => r.units_available < 1)) {
        throw AppError.conflict('Room is no longer available');
      }
      const duplicate = await sequelize.query(
        `SELECT 1 FROM bookings WHERE pricing_details->>'quoteId' = :quoteId`,
        { replacements: q, type: QueryTypes.SELECT, transaction: t },
      );
      if (duplicate.length) throw AppError.conflict('This quote has already been used for a booking');

      await sequelize.query(
        `UPDATE room_calendar SET units_available = units_available - 1
         WHERE room_id = :roomId AND date >= :checkIn AND date < :checkOut`,
        { replacements: q, transaction: t },
      );

      const created = await Booking.create({
        userId: user.id,
        roomId: q.roomId,
        checkIn: q.checkIn,
        checkOut: q.checkOut,
        guests: q.guests,
        nightlyPrice: Math.round((q.total / nights.length) * 100) / 100,
        totalPrice: q.total,
        status: 'CONFIRMED',
        channel,
        pricingDetails: { quoteId: q.quoteId, policyVersion: q.policyVersion, nights: q.nights },
      }, { transaction: t });

      // Per-night prices frozen now: later base-price changes never alter this booking.
      await BookingNight.bulkCreate(
        q.nights.map((n) => ({ bookingId: created.id, date: n.date, price: n.price, multiplier: n.multiplier })),
        { transaction: t },
      );
      return created;
    },
  );
  activity.log(user.id, 'BOOKING_CREATED', 'booking', booking.id, { roomId: q.roomId, total: q.total });
  // The booking is already committed. Email is sent afterwards; if it fails the booking still stands.
  const result = await getBookingForUser(user, booking.id);
  result.confirmationEmailSent = await bookingNotifications.sendBookingConfirmation({ user, booking: result });
  return result;
}

const bookingInclude = [
  { model: Room, as: 'room', attributes: ['id', 'roomType', 'capacity', 'hotelId'], include: [{ model: Hotel, as: 'hotel', attributes: ['id', 'name', 'address', 'neighbourhood', 'city', 'imageUrl', 'checkInTime', 'checkOutTime', 'freeCancellationHours'] }] },
  { model: BookingNight, as: 'nights', attributes: ['date', 'price', 'multiplier'] },
];

function decorate(booking) {
  const json = booking.toJSON();
  json.canCancel = canCancel(json);
  return json;
}

/** Free cancellation until `freeCancellationHours` before the hotel's check-in time. */
function canCancel(b) {
  if (b.status !== 'CONFIRMED') return false;
  const hotel = b.room && b.room.hotel;
  const hours = hotel ? hotel.freeCancellationHours : 48;
  const checkInAt = new Date(`${b.checkIn}T${(hotel && hotel.checkInTime) || '14:00'}:00Z`);
  return Date.now() <= checkInAt.getTime() - hours * 3600 * 1000;
}

async function listBookingsForUser(user, { status, page = 1, pageSize = 20 }) {
  const where = { userId: user.id };
  if (status) where.status = status;
  const { rows, count } = await Booking.findAndCountAll({
    where,
    include: bookingInclude,
    order: [['checkIn', 'DESC']],
    limit: pageSize,
    offset: (page - 1) * pageSize,
    distinct: true,
  });
  return { items: rows.map(decorate), total: count, page, pageSize };
}

async function getBookingForUser(user, id) {
  const booking = await Booking.findOne({ where: { id, userId: user.id }, include: bookingInclude });
  if (!booking) throw AppError.notFound('Booking not found');
  return decorate(booking);
}

/** Cancels inside a transaction and returns the nights to inventory. */
async function cancelBooking(user, id) {
  await sequelize.transaction(async (t) => {
    const booking = await Booking.findOne({ where: { id, userId: user.id }, transaction: t, lock: t.LOCK.UPDATE });
    if (!booking) throw AppError.notFound('Booking not found');
    if (booking.status !== 'CONFIRMED') throw AppError.badRequest('Only confirmed bookings can be cancelled');
    const room = await Room.findByPk(booking.roomId, { include: [{ model: Hotel, as: 'hotel' }], transaction: t });
    if (!canCancel({ ...booking.toJSON(), room: room.toJSON() })) {
      throw AppError.badRequest('The free-cancellation window for this booking has passed');
    }
    await markCancelled(booking, { cancelledBy: user.id, reason: 'Cancelled by guest' }, t);
  });
  activity.log(user.id, 'BOOKING_CANCELLED', 'booking', Number(id), { by: 'traveller' });
  return getBookingForUser(user, id);
}

/**
 * Cancels a (row-locked) booking inside the caller's transaction and returns its nights to inventory.
 * Shared by traveller cancellation and manager booking management.
 */
async function markCancelled(booking, { cancelledBy, reason }, t) {
  await sequelize.query(
    `UPDATE room_calendar c SET units_available = LEAST(c.units_available + 1, r.total_units)
     FROM rooms r WHERE r.id = c.room_id AND c.room_id = :roomId
     AND c.date >= :checkIn AND c.date < :checkOut`,
    { replacements: { roomId: booking.roomId, checkIn: booking.checkIn, checkOut: booking.checkOut }, transaction: t },
  );
  booking.status = 'CANCELLED';
  booking.cancelledAt = new Date();
  booking.cancelledBy = cancelledBy;
  booking.cancellationReason = reason;
  await booking.save({ transaction: t });
}

module.exports = { createBooking, listBookingsForUser, getBookingForUser, cancelBooking, canCancel, markCancelled, activeBookingForHotelPage, ACTIVE_BOOKING_STATUSES };
