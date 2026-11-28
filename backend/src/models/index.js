const sequelize = require('../config/database');
const User = require('./User');
const TravellerPreference = require('./TravellerPreference');
const KycRequest = require('./KycRequest');
const Hotel = require('./Hotel');
const Room = require('./Room');
const RoomCalendar = require('./RoomCalendar');
const Booking = require('./Booking');
const BookingNight = require('./BookingNight');
const Review = require('./Review');
const AspectScore = require('./AspectScore');
const GreenScore = require('./GreenScore');
const PoiCache = require('./PoiCache');
const InventoryItem = require('./InventoryItem');
const GrowthForecast = require('./GrowthForecast');
const Favourite = require('./Favourite');
const ModelPrediction = require('./ModelPrediction');
const ActivityLog = require('./ActivityLog');
const EmailVerification = require('./EmailVerification');
const UserProfile = require('./UserProfile');

User.hasOne(TravellerPreference, { foreignKey: 'userId', as: 'preferences' });
TravellerPreference.belongsTo(User, { foreignKey: 'userId' });

User.hasMany(KycRequest, { foreignKey: 'managerId', as: 'kycRequests' });
KycRequest.belongsTo(User, { foreignKey: 'managerId', as: 'manager' });
KycRequest.belongsTo(User, { foreignKey: 'reviewedBy', as: 'reviewer' });

User.hasMany(Hotel, { foreignKey: 'managerId', as: 'hotels' });
Hotel.belongsTo(User, { foreignKey: 'managerId', as: 'manager' });

Hotel.hasMany(Room, { foreignKey: 'hotelId', as: 'rooms' });
Room.belongsTo(Hotel, { foreignKey: 'hotelId', as: 'hotel' });

Room.hasMany(RoomCalendar, { foreignKey: 'roomId', as: 'calendar' });
RoomCalendar.belongsTo(Room, { foreignKey: 'roomId' });

User.hasMany(Booking, { foreignKey: 'userId', as: 'bookings' });
Booking.belongsTo(User, { foreignKey: 'userId', as: 'user' });
Room.hasMany(Booking, { foreignKey: 'roomId', as: 'bookings' });
Booking.belongsTo(Room, { foreignKey: 'roomId', as: 'room' });
Booking.hasMany(BookingNight, { foreignKey: 'bookingId', as: 'nights' });
BookingNight.belongsTo(Booking, { foreignKey: 'bookingId' });

Hotel.hasMany(Review, { foreignKey: 'hotelId', as: 'reviews' });
Review.belongsTo(Hotel, { foreignKey: 'hotelId', as: 'hotel' });
Review.belongsTo(User, { foreignKey: 'userId', as: 'author' });

Hotel.hasMany(AspectScore, { foreignKey: 'hotelId', as: 'aspectScores' });
Hotel.hasOne(GreenScore, { foreignKey: 'hotelId', as: 'greenScore' });
GreenScore.belongsTo(Hotel, { foreignKey: 'hotelId' });

Hotel.hasMany(InventoryItem, { foreignKey: 'hotelId', as: 'inventory' });
InventoryItem.belongsTo(Hotel, { foreignKey: 'hotelId', as: 'hotel' });

ActivityLog.belongsTo(User, { foreignKey: 'actorId', as: 'actor' });
Booking.belongsTo(User, { foreignKey: 'cancelledBy', as: 'canceller' });

User.hasMany(Favourite, { foreignKey: 'userId', as: 'favourites' });
Favourite.belongsTo(Hotel, { foreignKey: 'hotelId', as: 'hotel' });

User.hasMany(EmailVerification, { foreignKey: 'userId', as: 'emailVerifications' });
EmailVerification.belongsTo(User, { foreignKey: 'userId' });
User.hasOne(UserProfile, { foreignKey: 'userId', as: 'profile' });
UserProfile.belongsTo(User, { foreignKey: 'userId' });

module.exports = {
  sequelize,
  User,
  TravellerPreference,
  KycRequest,
  Hotel,
  Room,
  RoomCalendar,
  Booking,
  BookingNight,
  Review,
  AspectScore,
  GreenScore,
  PoiCache,
  InventoryItem,
  GrowthForecast,
  Favourite,
  ModelPrediction,
  ActivityLog,
  EmailVerification,
  UserProfile,
};
