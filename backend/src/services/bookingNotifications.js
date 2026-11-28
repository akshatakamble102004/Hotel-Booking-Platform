/* Booking confirmation email. Called only after the booking is committed to PostgreSQL. */
const env = require('../config/env');
const mail = require('./mailService');
const { nightsBetween } = require('../utils/dates');

const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: env.currencyCode || 'INR', maximumFractionDigits: 2 }).format(Number(v) || 0);

/**
 * Emails the traveller the details of a confirmed booking.
 * Resolves to true only when the mail server accepted the message. Never throws: a failed email
 * must not turn a saved booking into an error.
 */
async function sendBookingConfirmation({ user, booking }) {
  const hotel = (booking.room && booking.room.hotel) || {};
  const nights = nightsBetween(booking.checkIn, booking.checkOut).length;
  const rows = [
    ['Booking ID', `#${booking.id}`],
    ['Hotel', hotel.name],
    ['Hotel address', hotel.address],
    ['Room type', booking.room && booking.room.roomType],
    ['Check-in', `${booking.checkIn}${hotel.checkInTime ? ` (from ${hotel.checkInTime})` : ''}`],
    ['Check-out', `${booking.checkOut}${hotel.checkOutTime ? ` (by ${hotel.checkOutTime})` : ''}`],
    ['Nights', nights],
    ['Number of guests', booking.guests],
    ['Number of rooms', 1],
    ['Total amount', money(booking.totalPrice)],
    ['Booking status', booking.status],
  ];
  const text = `Your booking is confirmed!\n\n${rows.map(([k, v]) => `${k}: ${v || '-'}`).join('\n')}\n\n`
    + 'You can view this booking in your StayWise account under My bookings.\n';
  const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:auto;color:#1e293b">
  <div style="background:#0f172a;color:#f8f7f4;padding:18px 24px;border-radius:12px 12px 0 0;border-bottom:3px solid #c9a96e;font-weight:700;font-size:18px">StayWise</div>
  <div style="background:#ffffff;border:1px solid #e2e8f0;border-top:none;padding:24px;border-radius:0 0 12px 12px">
    <h2 style="margin:0 0 8px;color:#0f172a">Your booking is confirmed!</h2>
    <p style="margin:0 0 16px;color:#64748b">Hello ${esc(user.name)}, thank you for booking with StayWise.</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      ${rows.map(([k, v]) => `<tr><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;color:#64748b;width:40%">${esc(k)}</td><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;font-weight:600">${esc(v || '-')}</td></tr>`).join('')}
    </table>
  </div></div>`;
  try {
    await mail.send({ to: user.email, subject: `Booking confirmed: ${hotel.name || 'your stay'} (#${booking.id})`, text, html });
    return true;
  } catch (err) {
    if (!env.isTest) console.error(`[mail] booking #${booking.id} saved, but confirmation email not sent: ${err.code || err.message}`);
    return false;
  }
}

module.exports = { sendBookingConfirmation };
