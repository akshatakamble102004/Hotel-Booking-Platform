const AppError = require('../utils/AppError');
const hotelService = require('../services/hotelService');
const analyticsService = require('../services/analyticsService');

async function scope(req) {
  const ids = await hotelService.ownedHotelIds(req.user.id, req.query.hotelId ? Number(req.query.hotelId) : undefined);
  if (!ids.length) throw AppError.notFound('Add a hotel first to see analytics');
  return ids;
}

module.exports = {
  async overview(req, res) { res.json({ success: true, data: await analyticsService.overview(await scope(req)) }); },
  async cancellation(req, res) { res.json({ success: true, data: await analyticsService.cancellation(await scope(req)) }); },
  async adr(req, res) { res.json({ success: true, data: await analyticsService.adr(await scope(req)) }); },
  async demand(req, res) { res.json({ success: true, data: await analyticsService.demand(await scope(req)) }); },
  async predictCancellation(req, res) { res.json({ success: true, data: await analyticsService.predictCancellation(req.user.id, req.body) }); },
  async predictAdr(req, res) { res.json({ success: true, data: await analyticsService.predictAdr(req.user.id, req.body) }); },
  async growth(req, res) { res.json({ success: true, data: await analyticsService.growth() }); },
  async models(req, res) {
    const m = await analyticsService.getModelMetrics();
    if (!m.available) throw AppError.unavailable(m.message);
    res.json({ success: true, data: m.data });
  },
};
