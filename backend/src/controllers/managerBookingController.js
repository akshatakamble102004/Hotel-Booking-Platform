const { sequelize, Booking, Room, Hotel } = require('../models');
const AppError = require('../utils/AppError');
const { today } = require('../utils/dates');
const hotelService = require('../services/hotelService');
const bookingService = require('../services/bookingService');
const bookingQueryService = require('../services/bookingQueryService');
const activity = require('../services/activityService');

const num = (v) => (v === undefined || v === '' ? undefined : Number(v));

/** Bookings for the manager's own hotels only. */
async function list(req, res) {
  const hotelIds = await hotelService.ownedHotelIds(req.user.id);
  const data = await bookingQueryService.listBookings({
    hotelIds,
    hotelId: num(req.query.hotelId),
    status: req.query.status,
    search: req.query.search,
    from: req.query.from,
    to: req.query.to,
    when: req.query.when,
    page: num(req.query.page) || 1,
    pageSize: Math.min(num(req.query.pageSize) || 25, 100),
  });
  res.json({ success: true, data });
}

/** Locks a booking that belongs to one of the manager's hotels. */
async function getOwnedBookingForUpdate(managerId, id, t) {
  const booking = await Booking.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
  if (!booking) throw AppError.notFound('Booking not found');
  const room = await Room.findByPk(booking.roomId, { include: [{ model: Hotel, as: 'hotel', attributes: ['id', 'managerId'] }], transaction: t });
  if (!room || room.hotel.managerId !== managerId) throw AppError.notFound('Booking not found');
  return booking;
}

/**
 * Manager actions on a booking:
 *   cancel   — any CONFIRMED booking that has not checked out yet; a reason is required and the
 *              nights are returned to inventory in the same transaction.
 *   complete — mark a CONFIRMED stay as completed once its check-in date has arrived.
 */
async function update(req, res) {
  const { action, reason } = req.body;
  const booking = await sequelize.transaction(async (t) => {
    const b = await getOwnedBookingForUpdate(req.user.id, req.params.id, t);
    if (b.status !== 'CONFIRMED') throw AppError.badRequest(`This booking is already ${b.status.toLowerCase()}`);
    if (action === 'cancel') {
      if (b.checkOut <= today()) throw AppError.badRequest('Past stays cannot be cancelled');
      await bookingService.markCancelled(b, { cancelledBy: req.user.id, reason: reason.trim() }, t);
    } else {
      if (b.checkIn > today()) throw AppError.badRequest('A stay can only be completed on or after its check-in date');
      b.status = 'COMPLETED';
      b.completedAt = new Date();
      await b.save({ transaction: t });
    }
    return b;
  });
  activity.log(req.user.id, action === 'cancel' ? 'BOOKING_CANCELLED' : 'BOOKING_COMPLETED', 'booking', booking.id, { by: 'manager', reason: reason || null });
  res.json({ success: true, data: { id: booking.id, status: booking.status, cancellationReason: booking.cancellationReason } });
}

module.exports = { list, update };
