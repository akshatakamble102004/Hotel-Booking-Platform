const { body, query, param } = require('express-validator');

const ASPECTS = ['Room & Comfort', 'Staff & Service', 'Cleanliness', 'Food & Dining', 'Location', 'Cost-effectiveness'];

const idParam = (name = 'id') => param(name).isInt({ min: 1 }).withMessage(`${name} must be a positive integer`).toInt();
const isoDate = (chain, label) => chain.matches(/^\d{4}-\d{2}-\d{2}$/).withMessage(`${label} must be YYYY-MM-DD`);
const stringArray = (field) => body(field).optional().isArray({ max: 50 }).withMessage(`${field} must be a list`)
  .custom((arr) => arr.every((s) => typeof s === 'string' && s.length <= 60)).withMessage(`${field} must contain short text values`);

const password = body('password').isString().isLength({ min: 8, max: 128 }).withMessage('Password must be 8-128 characters')
  .matches(/[A-Za-z]/).withMessage('Password must contain a letter')
  .matches(/\d/).withMessage('Password must contain a number');

module.exports = {
  ASPECTS,
  idParam,
  register: [
    body('name').trim().isLength({ min: 2, max: 120 }).withMessage('Name must be 2-120 characters'),
    body('email').trim().isEmail().withMessage('A valid email is required').isLength({ max: 255 }),
    password,
    body('role').isIn(['TRAVELLER', 'MANAGER']).withMessage('Role must be TRAVELLER or MANAGER'),
    body('phone').optional({ values: 'falsy' }).trim().matches(/^[+\d][\d\s-]{6,20}$/).withMessage('Invalid phone number'),
  ],
  login: [
    body('email').trim().isEmail().withMessage('A valid email is required'),
    body('password').isString().notEmpty().withMessage('Password is required'),
    body('role').optional({ values: 'falsy' }).isIn(['TRAVELLER', 'MANAGER', 'ADMIN']).withMessage('Invalid login type'),
  ],
  preferences: [
    body('budgetMin').optional({ values: 'null' }).isFloat({ min: 0, max: 10000000 }).withMessage('Budget must be a positive number').toFloat(),
    body('budgetMax').optional({ values: 'null' }).isFloat({ min: 0, max: 10000000 }).withMessage('Budget must be a positive number').toFloat(),
    body('preferredArea').optional({ values: 'null' }).isString().trim().isLength({ max: 120 }),
    body('roomType').optional({ values: 'null' }).isString().trim().isLength({ max: 60 }),
    stringArray('facilities'),
    stringArray('interests'),
    body('aspectWeights').optional().isObject().withMessage('aspectWeights must be an object')
      .custom((o) => Object.entries(o).every(([k, v]) => ASPECTS.includes(k) && Number(v) >= 0 && Number(v) <= 5))
      .withMessage(`aspectWeights keys must be one of: ${ASPECTS.join(', ')} with values 0-5`),
    body('travellers').optional({ values: 'null' }).isInt({ min: 1, max: 20 }).withMessage('Travellers must be 1-20').toInt(),
    body('tripDuration').optional({ values: 'null' }).isInt({ min: 1, max: 60 }).withMessage('Trip duration must be 1-60 days').toInt(),
  ],
  tripPlan: [
    body('hotelId').optional({ values: 'null' }).isInt({ min: 1 }).toInt(),
    body('destination').if(body('hotelId').not().exists({ values: 'null' })).trim().notEmpty().withMessage('Choose a destination or a hotel'),
    isoDate(body('startDate'), 'Start date'),
    body('days').isInt({ min: 1, max: 14 }).withMessage('Days must be 1-14').toInt(),
    body('budget').isFloat({ min: 0, max: 10000000 }).withMessage('Budget must be a positive number').toFloat(),
    body('travellers').optional().isInt({ min: 1, max: 20 }).toInt(),
    stringArray('interests'),
  ],
  quote: [
    idParam('id'), idParam('roomId'),
    isoDate(query('checkIn'), 'Check-in'),
    isoDate(query('checkOut'), 'Check-out'),
    query('guests').optional().isInt({ min: 1, max: 20 }).withMessage('Guests must be 1-20'),
  ],
  booking: [body('quoteToken').isString().isLength({ min: 20, max: 4000 }).withMessage('A valid price quote is required')],
  reviewSubmit: [
    idParam('id'),
    body('rating').isInt({ min: 1, max: 5 }).withMessage('Rating must be 1-5').toInt(),
    body('title').optional().isString().trim().isLength({ max: 200 }),
    body('text').isString().trim().isLength({ min: 20, max: 5000 }).withMessage('Review must be 20-5000 characters'),
  ],
  reviewAnalyze: [
    body('text').isString().trim().isLength({ min: 3, max: 5000 }).withMessage('Text must be 3-5000 characters'),
    body('rating').optional({ values: 'null' }).isInt({ min: 1, max: 5 }).withMessage('Rating must be 1-5').toInt(),
  ],
  chat: [
    body('message').isString().trim().isLength({ min: 1, max: 500 }).withMessage('Message must be 1-500 characters'),
    body('hotelId').optional({ values: 'null' }).isInt({ min: 1 }).toInt(),
  ],
  kyc: [
    body('fullName').trim().isLength({ min: 2, max: 120 }).withMessage('Full name is required'),
    body('phone').trim().matches(/^[+\d][\d\s-]{6,20}$/).withMessage('A valid phone number is required'),
    body('businessName').trim().isLength({ min: 2, max: 160 }).withMessage('Business name is required'),
    body('propertyAddress').trim().isLength({ min: 5, max: 500 }).withMessage('Property address is required'),
  ],
  kycReview: [
    idParam('id'),
    body('status').isIn(['APPROVED', 'REJECTED']).withMessage('Status must be APPROVED or REJECTED'),
    body('reason').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 }),
  ],
  hotel: (partial) => {
    const opt = (chain) => (partial ? chain.optional() : chain);
    return [
      opt(body('name')).trim().isLength({ min: 2, max: 160 }).withMessage('Hotel name must be 2-160 characters'),
      body('description').optional().isString().isLength({ max: 5000 }),
      opt(body('address')).isString().trim().isLength({ min: 3, max: 500 }).withMessage('Address is required'),
      body('city').optional().isString().trim().isLength({ max: 120 }),
      opt(body('latitude')).isFloat({ min: -90, max: 90 }).withMessage('Latitude must be between -90 and 90').toFloat(),
      opt(body('longitude')).isFloat({ min: -180, max: 180 }).withMessage('Longitude must be between -180 and 180').toFloat(),
      opt(body('neighbourhood')).isString().trim().isLength({ min: 2, max: 120 }).withMessage('Neighbourhood is required'),
      body('starRating').optional({ values: 'null' }).isInt({ min: 1, max: 5 }).toInt(),
      stringArray('amenities'),
      body('greenInformation').optional().isObject().withMessage('greenInformation must be an object'),
      body('imageUrl').optional({ values: 'falsy' }).isString().isLength({ max: 500 }),
      body('panoramaUrl').optional({ values: 'falsy' }).isString().isLength({ max: 500 }),
      body('checkInTime').optional().matches(/^([01]\d|2[0-3]):[0-5]\d$/).withMessage('Check-in time must be HH:MM'),
      body('checkOutTime').optional().matches(/^([01]\d|2[0-3]):[0-5]\d$/).withMessage('Check-out time must be HH:MM'),
      body('freeCancellationHours').optional().isInt({ min: 0, max: 720 }).toInt(),
    ];
  },
  room: (partial) => {
    const opt = (chain) => (partial ? chain.optional() : chain);
    return [
      ...(partial ? [] : [body('hotelId').isInt({ min: 1 }).withMessage('hotelId is required').toInt()]),
      opt(body('roomType')).isString().trim().isLength({ min: 2, max: 60 }).withMessage('Room type is required'),
      body('description').optional().isString().isLength({ max: 2000 }),
      opt(body('capacity')).isInt({ min: 1, max: 20 }).withMessage('Capacity must be 1-20').toInt(),
      opt(body('basePrice')).isFloat({ gt: 0, max: 10000000 }).withMessage('Base price must be greater than 0').toFloat(),
      opt(body('totalUnits')).isInt({ min: 1, max: 1000 }).withMessage('Total units must be 1-1000').toInt(),
      stringArray('amenities'),
      body('panoramaUrl').optional({ values: 'falsy' }).isString().isLength({ max: 500 }),
    ];
  },
  calendarPrice: [
    idParam('id'),
    isoDate(body('from'), 'From'),
    isoDate(body('to'), 'To'),
    body('price').optional({ values: 'null' }).isFloat({ gt: 0, max: 10000000 }).withMessage('Price must be greater than 0').toFloat(),
  ],
  inventory: (partial) => {
    const opt = (chain) => (partial ? chain.optional() : chain);
    return [
      opt(body('hotelId')).isInt({ min: 1 }).withMessage('hotelId is required').toInt(),
      opt(body('name')).isString().trim().isLength({ min: 1, max: 160 }).withMessage('Item name is required'),
      body('category').optional().isString().trim().isLength({ max: 60 }),
      opt(body('quantity')).isFloat({ min: 0, max: 100000000 }).withMessage('Quantity must be zero or more').toFloat(),
      opt(body('unit')).isString().trim().isLength({ min: 1, max: 30 }).withMessage('Unit is required'),
      opt(body('reorderLevel')).isFloat({ min: 0, max: 100000000 }).withMessage('Reorder level must be zero or more').toFloat(),
      body('expiryDate').optional({ values: 'falsy' }).matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('Expiry date must be YYYY-MM-DD'),
    ];
  },
  inventoryAdjust: [idParam('id'), body('delta').isFloat({ min: -100000000, max: 100000000 }).withMessage('delta must be a number').toFloat()],
  cancellationPredict: [
    body('hotel').isIn(['City Hotel', 'Resort Hotel']).withMessage('hotel must be City Hotel or Resort Hotel'),
    body('lead_time').isInt({ min: 0, max: 800 }).withMessage('lead_time must be 0-800 days').toInt(),
    body('adr').isFloat({ min: 0, max: 5000 }).withMessage('adr must be 0-5000').toFloat(),
    body('adults').isInt({ min: 1, max: 20 }).toInt(),
    body('stays_in_weekend_nights').isInt({ min: 0, max: 30 }).toInt(),
    body('stays_in_week_nights').isInt({ min: 0, max: 60 }).toInt(),
  ],
  adrPredict: [
    body('hotel').isIn(['City Hotel', 'Resort Hotel']).withMessage('hotel must be City Hotel or Resort Hotel'),
    body('arrival_date_month').isString().notEmpty().withMessage('arrival_date_month is required'),
    body('adults').isInt({ min: 1, max: 20 }).toInt(),
  ],
  managerBookingAction: [
    idParam('id'),
    body('action').isIn(['cancel', 'complete']).withMessage('action must be cancel or complete'),
    body('reason').if(body('action').equals('cancel')).isString().trim().isLength({ min: 3, max: 500 })
      .withMessage('Give the guest a reason for the cancellation (3-500 characters)'),
  ],
  activeFlag: [
    idParam('id'),
    body('isActive').isBoolean().withMessage('isActive must be true or false').toBoolean(),
    body('reason').optional({ values: 'null' }).isString().trim().isLength({ max: 500 }),
  ],
  bookingFilters: [
    query('status').optional({ values: 'falsy' }).isIn(['CONFIRMED', 'CANCELLED', 'COMPLETED']),
    query('when').optional({ values: 'falsy' }).isIn(['upcoming', 'in_house', 'past']),
    query('from').optional({ values: 'falsy' }).matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('from must be YYYY-MM-DD'),
    query('to').optional({ values: 'falsy' }).matches(/^\d{4}-\d{2}-\d{2}$/).withMessage('to must be YYYY-MM-DD'),
    query('hotelId').optional({ values: 'falsy' }).isInt({ min: 1 }),
  ],
  moderate: [idParam('id'), body('moderationStatus').isIn(['APPROVED', 'HIDDEN', 'FLAGGED']).withMessage('Invalid moderation status')],
};
