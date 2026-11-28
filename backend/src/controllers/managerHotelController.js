const { sequelize, Hotel, Room, Booking } = require('../models');
const AppError = require('../utils/AppError');
const hotelService = require('../services/hotelService');
const calendarService = require('../services/calendarService');
const greenService = require('../services/greenService');
const { parseDate, addDays, diffDays } = require('../utils/dates');
const activity = require('../services/activityService');

const HOTEL_FIELDS = ['name', 'description', 'address', 'city', 'latitude', 'longitude', 'neighbourhood', 'starRating', 'amenities', 'greenInformation', 'imageUrl', 'panoramaUrl', 'checkInTime', 'checkOutTime', 'freeCancellationHours'];
const ROOM_FIELDS = ['roomType', 'description', 'capacity', 'basePrice', 'totalUnits', 'amenities', 'panoramaUrl'];

const pick = (body, fields) => Object.fromEntries(fields.filter((f) => body[f] !== undefined).map((f) => [f, body[f]]));

/** Green score depends on facilities and location, so it is refreshed after hotel edits (best effort). */
function refreshGreen(hotelId) {
  greenService.recomputeGreenScores([hotelId]).catch(() => {});
}

async function listHotels(req, res) {
  const hotels = await Hotel.findAll({
    where: { managerId: req.user.id },
    include: [{ model: Room, as: 'rooms' }, { association: 'greenScore' }],
    order: [['id', 'ASC'], [{ model: Room, as: 'rooms' }, 'id', 'ASC']],
  });
  res.json({ success: true, data: hotels });
}

async function getHotel(req, res) {
  const hotel = await hotelService.getOwnedHotel(req.user.id, req.params.id);
  res.json({ success: true, data: await hotelService.getHotelDetails(hotel.id, { includeInactive: true }) });
}

async function createHotel(req, res) {
  const hotel = await Hotel.create({ ...pick(req.body, HOTEL_FIELDS), managerId: req.user.id });
  refreshGreen(hotel.id);
  activity.log(req.user.id, 'HOTEL_CREATED', 'hotel', hotel.id, { name: hotel.name });
  res.status(201).json({ success: true, data: hotel });
}

async function updateHotel(req, res) {
  const hotel = await hotelService.getOwnedHotel(req.user.id, req.params.id);
  await hotel.update(pick(req.body, HOTEL_FIELDS));
  refreshGreen(hotel.id);
  res.json({ success: true, data: hotel });
}

async function deleteHotel(req, res) {
  const hotel = await hotelService.getOwnedHotel(req.user.id, req.params.id);
  const bookings = await Booking.count({ include: [{ model: Room, as: 'room', where: { hotelId: hotel.id }, attributes: [] }] });
  if (bookings) throw AppError.conflict('Hotels with booking history cannot be deleted (booking records must be preserved)');
  await hotel.destroy();
  activity.log(req.user.id, 'HOTEL_DELETED', 'hotel', hotel.id, { name: hotel.name });
  res.json({ success: true, data: { id: hotel.id } });
}

async function uploadHotelPanorama(req, res) {
  const hotel = await hotelService.getOwnedHotel(req.user.id, req.params.id);
  if (!req.file) throw AppError.badRequest('A panorama image is required');
  await hotel.update({ panoramaUrl: `/uploads/panoramas/${req.file.filename}` });
  res.json({ success: true, data: hotel });
}

// ----- Rooms -----

async function getOwnedRoom(managerId, roomId, transaction) {
  const room = await Room.findByPk(roomId, { include: [{ model: Hotel, as: 'hotel', attributes: ['id', 'managerId', 'name'] }], transaction });
  if (!room || room.hotel.managerId !== managerId) throw AppError.notFound('Room not found');
  return room;
}

async function listRooms(req, res) {
  const ids = await hotelService.ownedHotelIds(req.user.id, req.query.hotelId ? Number(req.query.hotelId) : undefined);
  const rooms = await Room.findAll({
    where: { hotelId: ids },
    include: [{ model: Hotel, as: 'hotel', attributes: ['id', 'name'] }],
    order: [['hotelId', 'ASC'], ['basePrice', 'ASC']],
  });
  res.json({ success: true, data: rooms });
}

async function createRoom(req, res) {
  const room = await sequelize.transaction(async (t) => {
    await hotelService.getOwnedHotel(req.user.id, req.body.hotelId, t);
    const created = await Room.create({ ...pick(req.body, ROOM_FIELDS), hotelId: req.body.hotelId }, { transaction: t });
    await calendarService.initialiseRoomCalendar(created.id, t);
    return created;
  });
  activity.log(req.user.id, 'ROOM_CREATED', 'room', room.id, { roomType: room.roomType, hotelId: room.hotelId });
  res.status(201).json({ success: true, data: room });
}

/** Unit changes are propagated to every future calendar night; base-price changes only affect new quotes. */
async function updateRoom(req, res) {
  const room = await sequelize.transaction(async (t) => {
    const existing = await getOwnedRoom(req.user.id, req.params.id, t);
    const values = pick(req.body, ROOM_FIELDS);
    if (values.totalUnits !== undefined) {
      await calendarService.applyUnitChange(existing.id, Number(values.totalUnits) - existing.totalUnits, t);
    }
    await existing.update(values, { transaction: t });
    return existing;
  });
  res.json({ success: true, data: room });
}

async function deleteRoom(req, res) {
  const room = await getOwnedRoom(req.user.id, req.params.id);
  const bookings = await Booking.count({ where: { roomId: room.id } });
  if (bookings) throw AppError.conflict('Rooms with booking history cannot be deleted (booking records must be preserved)');
  await room.destroy();
  res.json({ success: true, data: { id: room.id } });
}

async function uploadRoomPanorama(req, res) {
  const room = await getOwnedRoom(req.user.id, req.params.id);
  if (!req.file) throw AppError.badRequest('A panorama image is required');
  await room.update({ panoramaUrl: `/uploads/panoramas/${req.file.filename}` });
  res.json({ success: true, data: room });
}

/** Sets (or clears, with price null) a nightly base-price override for a date range. */
async function setCalendarPrice(req, res) {
  const room = await getOwnedRoom(req.user.id, req.params.id);
  const { from, to, price } = req.body;
  if (!parseDate(from) || !parseDate(to) || to < from) throw AppError.badRequest('Provide a valid from/to date range');
  if (diffDays(from, to) > 366) throw AppError.badRequest('Date range too long');
  await calendarService.ensureCalendar(room.id, from, addDays(to, 1));
  const [, count] = await sequelize.query(
    'UPDATE room_calendar SET price = :price WHERE room_id = :roomId AND date BETWEEN :from AND :to',
    { replacements: { price: price ?? null, roomId: room.id, from, to } },
  );
  res.json({ success: true, data: { roomId: room.id, from, to, price: price ?? null, nightsUpdated: count.rowCount ?? count } });
}

async function getCalendar(req, res) {
  const room = await getOwnedRoom(req.user.id, req.params.id);
  const from = req.query.from || new Date().toISOString().slice(0, 10);
  const to = addDays(from, Math.min(Number(req.query.days) || 30, 90));
  const rows = await calendarService.getAvailability(room.id, from, to);
  res.json({ success: true, data: { room: { id: room.id, roomType: room.roomType, basePrice: room.basePrice, totalUnits: room.totalUnits }, nights: rows } });
}

module.exports = {
  listHotels, getHotel, createHotel, updateHotel, deleteHotel, uploadHotelPanorama,
  listRooms, createRoom, updateRoom, deleteRoom, uploadRoomPanorama, setCalendarPrice, getCalendar,
};
