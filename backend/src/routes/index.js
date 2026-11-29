const express = require('express');
const rateLimit = require('express-rate-limit');
const env = require('../config/env');
const validate = require('../middleware/validate');
const { authenticate, authorize, requireApprovedManager } = require('../middleware/auth');
const { kycUpload, panoramaUpload, avatarUpload } = require('../middleware/upload');
const asyncHandler = require('../utils/asyncHandler');
const v = require('./validators');

const auth = require('../controllers/authController');
const mail = require('../services/mailService');
const profile = require('../controllers/profileController');
const traveller = require('../controllers/travellerController');
const hotels = require('../controllers/hotelController');
const bookings = require('../controllers/bookingController');
const reviews = require('../controllers/reviewController');
const chat = require('../controllers/chatController');
const managerHotels = require('../controllers/managerHotelController');
const analytics = require('../controllers/managerAnalyticsController');
const inventoryController = require('../controllers/inventoryController');
const kyc = require('../controllers/kycController');
const managerBookings = require('../controllers/managerBookingController');
const admin_ = require('../controllers/adminController');
const ml = require('../services/mlClient');

const h = asyncHandler;
const router = express.Router();
const TRAVELLER = authorize('TRAVELLER');

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: env.isTest ? 1000 : 50, standardHeaders: true, legacyHeaders: false, message: { success: false, message: 'Too many attempts, please try again later' } });

router.get('/health', h(async (req, res) => {
  res.json({ success: true, data: { api: 'ok', mlService: (await ml.isAvailable()) ? 'ok' : 'unavailable', externalApis: env.enableExternalApis, currency: env.currencyCode } });
}));

// Verification endpoints get their own per-IP budget on top of the per-code attempt limit.
const otpLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: env.isTest ? 1000 : 30, standardHeaders: true, legacyHeaders: false, message: { success: false, message: 'Too many verification attempts, please try again later' } });

// ---------- Auth ----------
// Email-first registration: start (send code) -> verify (code) -> complete (details + optional photo).
router.post('/auth/register/start', otpLimiter, validate(v.registerStart), h(auth.registerStart));
router.post('/auth/register/resend', otpLimiter, validate(v.registerStart), h(auth.registerResend));
router.post('/auth/register/verify', otpLimiter, validate(v.registerVerify), h(auth.registerVerify));
router.post('/auth/register/complete', authLimiter, avatarUpload('photo'), validate(v.registerComplete), h(auth.registerComplete));
router.post('/auth/login', authLimiter, validate(v.login), h(auth.login));
router.get('/auth/me', authenticate, h(auth.me));

// ---------- Personal information (own account only: no user id in any of these routes) ----------
const me = express.Router();
me.use(authenticate, authorize('TRAVELLER', 'MANAGER'));
me.get('/profile', h(profile.get));
me.patch('/profile', validate(v.personalInfo), h(profile.update));
me.post('/avatar', avatarUpload('avatar'), h(profile.uploadAvatar));
me.delete('/avatar', h(profile.removeAvatar));
me.put('/password', authLimiter, validate(v.changePassword), h(profile.changePassword));
me.post('/email-change', otpLimiter, validate(v.emailChangeStart), h(profile.emailChangeStart));
me.post('/email-change/resend', otpLimiter, h(profile.emailChangeResend));
me.post('/email-change/verify', otpLimiter, validate(v.otpOnly), h(profile.emailChangeVerify));
me.delete('/email-change', h(profile.emailChangeCancel));
router.use('/me', me);

// ---------- Public hotel catalogue (read-only) ----------
router.get('/hotels', h(hotels.list));
router.get('/hotels/:id', validate([v.idParam()]), h(hotels.details));
router.get('/hotels/:id/nearby', validate([v.idParam()]), h(hotels.nearby));
router.get('/hotels/:id/rooms', validate([v.idParam()]), h(hotels.rooms));
router.get('/hotels/:id/reviews', validate([v.idParam()]), h(hotels.reviews));

// ---------- Traveller ----------
router.get('/hotels/:id/rooms/:roomId/quote', authenticate, TRAVELLER, validate(v.quote), h(hotels.quote));
router.post('/hotels/:id/reviews', authenticate, TRAVELLER, validate(v.reviewSubmit), h(hotels.submitReview));
router.get('/travellers/me/dashboard', authenticate, TRAVELLER, h(traveller.dashboard));
router.get('/travellers/me/preferences', authenticate, TRAVELLER, h(traveller.getPreferences));
router.put('/travellers/me/preferences', authenticate, TRAVELLER, validate(v.preferences), h(traveller.updatePreferences));
router.get('/travellers/me/favourites', authenticate, TRAVELLER, h(traveller.listFavourites));
router.post('/travellers/me/favourites/:hotelId', authenticate, TRAVELLER, validate([v.idParam('hotelId')]), h(traveller.addFavourite));
router.delete('/travellers/me/favourites/:hotelId', authenticate, TRAVELLER, validate([v.idParam('hotelId')]), h(traveller.removeFavourite));
router.get('/recommendations', authenticate, TRAVELLER, h(traveller.recommendations));
router.post('/trips/plan', authenticate, TRAVELLER, validate(v.tripPlan), h(traveller.planTrip));
router.post('/bookings', authenticate, TRAVELLER, validate(v.booking), h(bookings.create));
router.get('/bookings', authenticate, TRAVELLER, h(bookings.list));
router.get('/travellers/me/hotels/:id/active-booking', authenticate, TRAVELLER, validate([v.idParam()]), h(bookings.activeAtHotel));
router.get('/bookings/:id', authenticate, TRAVELLER, validate([v.idParam()]), h(bookings.get));
router.post('/bookings/:id/cancel', authenticate, TRAVELLER, validate([v.idParam()]), h(bookings.cancel));
router.post('/reviews/analyze', authenticate, validate(v.reviewAnalyze), h(reviews.analyze));
router.post('/chat', authenticate, validate(v.chat), h(chat.chat));

// ---------- Manager: KYC (available before approval) ----------
router.post('/kyc', authenticate, authorize('MANAGER'), kycUpload, validate(v.kyc), h(kyc.submit));
router.get('/kyc/:id/documents/:which', authenticate, authorize('MANAGER', 'ADMIN'),
  validate([v.idParam(), require('express-validator').param('which').isIn(['id', 'property'])]), h(kyc.document));

const manager = express.Router();
manager.use(authenticate, authorize('MANAGER'));
manager.get('/kyc', h(kyc.myRequests));
manager.use(requireApprovedManager); // everything below requires admin KYC approval

manager.get('/hotels', h(managerHotels.listHotels));
manager.post('/hotels', validate(v.hotel(false)), h(managerHotels.createHotel));
manager.get('/hotels/:id', validate([v.idParam()]), h(managerHotels.getHotel));
manager.put('/hotels/:id', validate([v.idParam(), ...v.hotel(true)]), h(managerHotels.updateHotel));
manager.delete('/hotels/:id', validate([v.idParam()]), h(managerHotels.deleteHotel));
manager.post('/hotels/:id/panorama', validate([v.idParam()]), panoramaUpload, h(managerHotels.uploadHotelPanorama));

manager.get('/rooms', h(managerHotels.listRooms));
manager.post('/rooms', validate(v.room(false)), h(managerHotels.createRoom));
manager.put('/rooms/:id', validate([v.idParam(), ...v.room(true)]), h(managerHotels.updateRoom));
manager.delete('/rooms/:id', validate([v.idParam()]), h(managerHotels.deleteRoom));
manager.post('/rooms/:id/panorama', validate([v.idParam()]), panoramaUpload, h(managerHotels.uploadRoomPanorama));
manager.get('/rooms/:id/calendar', validate([v.idParam()]), h(managerHotels.getCalendar));
manager.put('/rooms/:id/calendar', validate(v.calendarPrice), h(managerHotels.setCalendarPrice));

manager.get('/bookings', validate(v.bookingFilters), h(managerBookings.list));
manager.patch('/bookings/:id', validate(v.managerBookingAction), h(managerBookings.update));

manager.get('/analytics/overview', h(analytics.overview));
manager.get('/analytics/cancellation', h(analytics.cancellation));
manager.post('/analytics/cancellation/predict', validate(v.cancellationPredict), h(analytics.predictCancellation));
manager.get('/analytics/adr', h(analytics.adr));
manager.post('/analytics/adr/predict', validate(v.adrPredict), h(analytics.predictAdr));
manager.get('/analytics/demand', h(analytics.demand));
manager.get('/analytics/models', h(analytics.models));
manager.get('/growth', h(analytics.growth));

for (const [path, scope] of [['inventory', 'HOTEL'], ['restaurant-inventory', 'RESTAURANT']]) {
  const c = inventoryController(scope);
  manager.get(`/${path}`, h(c.list));
  manager.post(`/${path}`, validate(v.inventory(false)), h(c.create));
  manager.put(`/${path}/:id`, validate([v.idParam(), ...v.inventory(true)]), h(c.update));
  manager.patch(`/${path}/:id/quantity`, validate(v.inventoryAdjust), h(c.adjust));
  manager.delete(`/${path}/:id`, validate([v.idParam()]), h(c.remove));
}
router.use('/manager', manager);

// ---------- Admin ----------
const admin = express.Router();
admin.use(authenticate, authorize('ADMIN'));
admin.get('/stats', h(kyc.adminStats));
// Email (OTP) service health for administrators: re-checks the SMTP login; never returns credentials.
admin.get('/email-status', h(async (req, res) => {
  await mail.verifyConnection();
  res.json({ success: true, data: mail.getStatus() });
}));
admin.get('/kyc', h(kyc.adminList));
admin.patch('/kyc/:id', validate(v.kycReview), h(kyc.adminReview));
admin.get('/reviews/flagged', h(kyc.flaggedReviews));
admin.patch('/reviews/:id', validate(v.moderate), h(kyc.moderateReview));
admin.get('/analytics', h(admin_.analytics));
admin.get('/users', h(admin_.users));
admin.patch('/users/:id/status', validate(v.activeFlag), h(admin_.setUserStatus));
admin.get('/managers', h(admin_.managers));
admin.get('/hotels', h(admin_.hotels));
admin.patch('/hotels/:id/status', validate(v.activeFlag), h(admin_.setHotelStatus));
admin.get('/bookings', validate(v.bookingFilters), h(admin_.bookings));
admin.get('/activity', h(admin_.activity));
router.use('/admin', admin);

module.exports = router;
