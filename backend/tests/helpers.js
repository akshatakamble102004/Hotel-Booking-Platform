const bcrypt = require('bcryptjs');
const request = require('supertest');
const app = require('../src/app');
const { sequelize, User } = require('../src/models');
const { signToken } = require('../src/middleware/auth');

const api = () => request(app);
const PASSWORD = 'Passw0rd!test';

async function resetDb() {
  await sequelize.query(`TRUNCATE users, hotels, rooms, room_calendar, bookings, booking_nights, reviews, kyc_requests,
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

const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

module.exports = { api, resetDb, createUser, createHotelWithRoom, day, PASSWORD, sequelize };
