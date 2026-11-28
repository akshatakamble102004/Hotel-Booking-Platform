const bcrypt = require('bcryptjs');
const request = require('supertest');
const app = require('../src/app');
const { sequelize, User } = require('../src/models');
const { signToken } = require('../src/middleware/auth');

const api = () => request(app);
const PASSWORD = 'Passw0rd!test';

async function resetDb() {
  await sequelize.query(`TRUNCATE users, email_verifications, user_profiles, hotels, rooms, room_calendar, bookings, booking_nights, reviews, kyc_requests,
    inventory_items, traveller_preferences, favourites, poi_cache, green_scores, aspect_scores, activity_log RESTART IDENTITY CASCADE`);
}

let counter = 0;
async function createUser(role, extra = {}) {
  counter += 1;
  const user = await User.create({
    name: `${role} ${counter}`,
    email: `${role.toLowerCase()}${counter}-${Date.now()}@test.local`,
    passwordHash: await bcrypt.hash(PASSWORD, 4),
    role,
    managerStatus: role === 'MANAGER' ? 'APPROVED' : null,
    emailVerified: true,
    ...extra,
  });
  return { user, token: signToken(user), auth: { Authorization: `Bearer ${signToken(user)}` } };
}

async function createHotelWithRoom(manager, room = {}) {
  const hotel = await api().post('/api/manager/hotels').set(manager.auth).send({
    name: 'Test Hotel', address: '1 Test Road', latitude: 13.75, longitude: 100.5, neighbourhood: 'Test Area',
    amenities: ['Free WiFi'], greenInformation: { solar_power: true },
  });
  const r = await api().post('/api/manager/rooms').set(manager.auth).send({
    hotelId: hotel.body.data.id, roomType: 'Standard', capacity: 2, basePrice: 4000, totalUnits: 1, ...room,
  });
  return { hotel: hotel.body.data, room: r.body.data };
}

// Reads the OTP from the in-memory test outbox (mail is never really sent in tests).
const mail = require('../src/services/mailService');
function lastCodeFor(email) {
  const msg = [...mail.testOutbox].reverse().find((m) => m.to === email.toLowerCase());
  return msg && msg.text.match(/code is: (\d{6})/)[1];
}

/** Register -> verify emailed code -> log in. Returns the login response body data ({ token, user }). */
/** Email-first registration: start -> verify code -> complete. Returns the registration token. */
async function verifiedRegistrationToken(email) {
  const start = await api().post('/api/auth/register/start').send({ email });
  if (start.status !== 201) throw new Error(`register/start failed: ${start.status} ${JSON.stringify(start.body)}`);
  const v = await api().post('/api/auth/register/verify').send({ email, otp: lastCodeFor(email) });
  if (v.status !== 200) throw new Error(`register/verify failed: ${v.status} ${JSON.stringify(v.body)}`);
  return v.body.data.registrationToken;
}

/** Full registration, then log in. Returns the login response data ({ token, user }). */
async function registerVerified(body) {
  const registrationToken = await verifiedRegistrationToken(body.email);
  const phone = body.phone || (body.role === 'MANAGER' ? '+91 98765 43210' : undefined);
  const done = await api().post('/api/auth/register/complete').send({ registrationToken, ...body, phone });
  if (done.status !== 201) throw new Error(`register/complete failed: ${done.status} ${JSON.stringify(done.body)}`);
  const login = await api().post('/api/auth/login').send({ email: body.email, password: body.password });
  return login.body.data;
}

const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

module.exports = { api, resetDb, createUser, createHotelWithRoom, day, PASSWORD, sequelize, lastCodeFor, registerVerified, verifiedRegistrationToken };
