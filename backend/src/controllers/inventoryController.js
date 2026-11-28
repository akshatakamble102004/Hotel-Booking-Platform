const { InventoryItem, Hotel } = require('../models');
const AppError = require('../utils/AppError');
const hotelService = require('../services/hotelService');
const inventoryService = require('../services/inventoryService');

const FIELDS = ['name', 'category', 'quantity', 'unit', 'reorderLevel', 'expiryDate'];
const pick = (body) => Object.fromEntries(FIELDS.filter((f) => body[f] !== undefined).map((f) => [f, body[f] === '' ? null : body[f]]));

/** One controller serves both modules; `scope` is HOTEL (F14) or RESTAURANT (F15). */
function inventoryController(scope) {
  async function getOwnedItem(req) {
    const item = await InventoryItem.findOne({
      where: { id: req.params.id, scope },
      include: [{ model: Hotel, as: 'hotel', attributes: ['id', 'managerId', 'name'] }],
    });
    if (!item || item.hotel.managerId !== req.user.id) throw AppError.notFound('Inventory item not found');
    return item;
  }

  return {
    async list(req, res) {
      const ids = await hotelService.ownedHotelIds(req.user.id);
      const data = await inventoryService.list(ids, scope, {
        search: req.query.search,
        alert: req.query.alert,
        hotelId: req.query.hotelId ? Number(req.query.hotelId) : undefined,
        page: Number(req.query.page) || 1,
        pageSize: Math.min(Number(req.query.pageSize) || 50, 200),
      });
      res.json({ success: true, data });
    },
    async create(req, res) {
      await hotelService.getOwnedHotel(req.user.id, req.body.hotelId);
      const item = await InventoryItem.create({ ...pick(req.body), hotelId: req.body.hotelId, scope });
      res.status(201).json({ success: true, data: inventoryService.decorate(item) });
    },
    async update(req, res) {
      const item = await getOwnedItem(req);
      if (req.body.hotelId && req.body.hotelId !== item.hotelId) {
        await hotelService.getOwnedHotel(req.user.id, req.body.hotelId);
        item.hotelId = req.body.hotelId;
      }
      await item.update(pick(req.body));
      res.json({ success: true, data: inventoryService.decorate(item) });
    },
    /** Stock movement: positive delta = received, negative = used. Quantity never goes below zero. */
    async adjust(req, res) {
      const item = await getOwnedItem(req);
      const next = Number(item.quantity) + Number(req.body.delta);
      if (next < 0) throw AppError.badRequest('Quantity cannot go below zero');
      await item.update({ quantity: next });
      res.json({ success: true, data: inventoryService.decorate(item) });
    },
    async remove(req, res) {
      const item = await getOwnedItem(req);
      await item.destroy();
      res.json({ success: true, data: { id: item.id } });
    },
  };
}

module.exports = inventoryController;
