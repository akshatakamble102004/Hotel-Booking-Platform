const bookingService = require('../services/bookingService');

async function create(req, res) {
  const booking = await bookingService.createBooking(req.user, { quoteToken: req.body.quoteToken });
  res.status(201).json({ success: true, data: booking });
}

async function list(req, res) {
  const data = await bookingService.listBookingsForUser(req.user, {
    status: req.query.status,
    page: Number(req.query.page) || 1,
    pageSize: Math.min(Number(req.query.pageSize) || 20, 50),
  });
  res.json({ success: true, data });
}

async function get(req, res) {
  res.json({ success: true, data: await bookingService.getBookingForUser(req.user, req.params.id) });
}

async function cancel(req, res) {
  res.json({ success: true, data: await bookingService.cancelBooking(req.user, req.params.id) });
}

async function activeAtHotel(req, res) {
  res.json({ success: true, data: await bookingService.activeBookingForHotelPage(req.user, Number(req.params.id)) });
}

module.exports = { create, list, get, cancel, activeAtHotel };
