const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { Room, Hotel } = require('../models');
const AppError = require('../utils/AppError');
const { today, parseDate, diffDays, nightsBetween } = require('../utils/dates');
const calendarService = require('./calendarService');
const holidayService = require('./holidayService');
const ml = require('./mlClient');

const MAX_NIGHTS = 30;

function validateStay(checkIn, checkOut, guests) {
  if (!parseDate(checkIn) || !parseDate(checkOut)) throw AppError.badRequest('Dates must be in YYYY-MM-DD format');
  if (checkIn < today()) throw AppError.badRequest('Check-in date cannot be in the past');
  if (checkOut <= checkIn) throw AppError.badRequest('Check-out must be after check-in');
  if (diffDays(checkIn, checkOut) > MAX_NIGHTS) throw AppError.badRequest(`Stays are limited to ${MAX_NIGHTS} nights`);
  if (diffDays(today(), checkIn) > calendarService.CALENDAR_HORIZON_DAYS) {
    throw AppError.badRequest('Bookings open up to one year in advance');
  }
  if (!Number.isInteger(guests) || guests < 1) throw AppError.badRequest('Guests must be a positive whole number');
}

/**
 * Builds a dynamic price quote. The Q-learning agent in the ML service chooses one multiplier
 * per night from the state (days before arrival, rooms remaining, demand bucket); the backend
 * only supplies the state inputs and applies Base Price x Multiplier.
 */
async function quote({ hotelId, roomId, checkIn, checkOut, guests, userId }) {
  validateStay(checkIn, checkOut, guests);
  const room = await Room.findOne({ where: { id: roomId, hotelId }, include: [{ model: Hotel, as: 'hotel' }] });
  if (!room || !room.hotel.isActive) throw AppError.notFound('Room not found');
  if (guests > room.capacity) throw AppError.badRequest(`This room fits at most ${room.capacity} guests`);

  const calendar = await calendarService.getAvailability(room.id, checkIn, checkOut);
  const occupancy = await calendarService.getHotelOccupancy(room.hotelId, checkIn, checkOut);
  const nights = nightsBetween(checkIn, checkOut);
  const { map: holidays, source: holidaySource } = await holidayService.holidayMapFor(nights);
  const unavailable = calendar.filter((c) => c.units_available < 1).map((c) => c.date);
  const byDate = Object.fromEntries(calendar.map((c) => [c.date, c]));

  const mlInput = {
    nights: nights.map((date) => {
      const weekday = parseDate(date).getUTCDay();
      return {
        date,
        days_before: diffDays(today(), date),
        remaining_units: byDate[date] ? byDate[date].units_available : 0,
        total_units: room.totalUnits,
        occupancy_rate: occupancy[date] || 0,
        is_weekend: weekday === 5 || weekday === 6,
        is_holiday: Boolean(holidays[date]),
      };
    }),
  };
  const mlResult = await ml.post('/pricing/quote', mlInput);

  const nightly = mlResult.nights.map((n, i) => {
    const cal = byDate[n.date];
    const basePrice = cal && cal.price ? Number(cal.price) : Number(room.basePrice);
    return {
      date: n.date,
      basePrice,
      multiplier: n.multiplier,
      price: Math.round(basePrice * n.multiplier),
      demand: n.demand_bucket,
      roomsRemaining: mlInput.nights[i].remaining_units,
      daysBeforeArrival: mlInput.nights[i].days_before,
      holiday: holidays[n.date] || null,
    };
  });
  const total = nightly.reduce((s, n) => s + n.price, 0);
  const available = unavailable.length === 0;

  const result = {
    hotelId: room.hotelId,
    hotelName: room.hotel.name,
    roomId: room.id,
    roomType: room.roomType,
    checkIn,
    checkOut,
    guests,
    currency: env.currencyCode,
    available,
    unavailableDates: unavailable,
    nights: nightly,
    basePrice: Number(room.basePrice),
    averageNightlyPrice: Math.round(total / nightly.length),
    averageMultiplier: Number((nightly.reduce((s, n) => s + n.multiplier, 0) / nightly.length).toFixed(2)),
    totalPrice: total,
    pricingModel: { name: 'q-learning', version: mlResult.policy_version, explanation: mlResult.explanation },
    holidaySource,
  };

  if (available) {
    const quoteId = crypto.randomUUID();
    result.quoteToken = jwt.sign(
      {
        quoteId, userId, roomId: room.id, checkIn, checkOut, guests,
        nights: nightly.map(({ date, price, multiplier }) => ({ date, price, multiplier })),
        total, policyVersion: mlResult.policy_version,
      },
      env.quoteSecret,
      { expiresIn: `${env.quoteTtlMinutes}m` },
    );
    result.quoteExpiresInMinutes = env.quoteTtlMinutes;
  }
  ml.logPrediction('dynamic_pricing', mlResult.policy_version, userId, mlInput, mlResult);
  return result;
}

function verifyQuoteToken(token, userId) {
  let payload;
  try {
    payload = jwt.verify(token, env.quoteSecret);
  } catch {
    throw AppError.badRequest('Your price quote has expired. Please request a new quote.');
  }
  if (payload.userId !== userId) throw AppError.forbidden('This quote belongs to another user');
  return payload;
}

module.exports = { quote, verifyQuoteToken, validateStay };
