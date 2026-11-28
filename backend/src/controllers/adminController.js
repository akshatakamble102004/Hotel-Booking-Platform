const adminService = require('../services/adminService');
const bookingQueryService = require('../services/bookingQueryService');
const activity = require('../services/activityService');

const num = (v) => (v === undefined || v === '' ? undefined : Number(v));
const paging = (q, max = 100) => ({ page: num(q.page) || 1, pageSize: Math.min(num(q.pageSize) || 25, max) });

module.exports = {
  async users(req, res) {
    res.json({ success: true, data: await adminService.listUsers({ role: req.query.role, search: req.query.search, status: req.query.status, ...paging(req.query) }) });
  },
  async setUserStatus(req, res) {
    const user = await adminService.setUserActive(req.user, req.params.id, req.body.isActive);
    activity.log(req.user.id, user.isActive ? 'USER_REACTIVATED' : 'USER_SUSPENDED', 'user', user.id, { email: user.email });
    res.json({ success: true, data: user });
  },
  async managers(req, res) {
    res.json({ success: true, data: await adminService.listManagers({ status: req.query.status, search: req.query.search }) });
  },
  async hotels(req, res) {
    res.json({ success: true, data: await adminService.listHotels({ search: req.query.search, status: req.query.status, ...paging(req.query) }) });
  },
  async setHotelStatus(req, res) {
    const hotel = await adminService.setHotelActive(req.params.id, req.body.isActive);
    activity.log(req.user.id, hotel.isActive ? 'HOTEL_LISTING_RESTORED' : 'HOTEL_LISTING_HIDDEN', 'hotel', hotel.id, { name: hotel.name, reason: req.body.reason || null });
    res.json({ success: true, data: hotel });
  },
  async bookings(req, res) {
    const data = await bookingQueryService.listBookings({
      hotelId: num(req.query.hotelId),
      status: req.query.status,
      search: req.query.search,
      from: req.query.from,
      to: req.query.to,
      when: req.query.when,
      includeDemo: req.query.includeDemo !== 'false',
      ...paging(req.query),
    });
    res.json({ success: true, data });
  },
  async analytics(req, res) {
    res.json({ success: true, data: await adminService.analytics() });
  },
  async activity(req, res) {
    res.json({ success: true, data: await adminService.listActivity({ action: req.query.action, ...paging(req.query) }) });
  },
};
