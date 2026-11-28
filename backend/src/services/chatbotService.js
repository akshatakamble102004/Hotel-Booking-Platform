const { Op } = require('sequelize');
const env = require('../config/env');
const { Hotel, Room, Booking, Review, AspectScore } = require('../models');
const { TfidfIndex } = require('../utils/tfidf');
const { today, addDays, parseDate } = require('../utils/dates');
const hotelService = require('./hotelService');
const calendarService = require('./calendarService');
const poiService = require('./poiService');

// Intent catalogue: example utterances (for TF-IDF) plus high-precision keywords (boost).
const INTENTS = {
  availability: {
    examples: ['what rooms are available', 'is there a room free tonight', 'room availability for my dates', 'any vacancy', 'can I book a room tomorrow', 'are rooms available this weekend'],
    keywords: ['available', 'availability', 'vacancy', 'free room', 'sold out'],
  },
  price: {
    examples: ['what is the price', 'how much does a room cost', 'room rate per night', 'cheapest room', 'price of deluxe room', 'tariff'],
    keywords: ['price', 'cost', 'rate', 'how much', 'cheap', 'tariff', 'expensive'],
  },
  nearby: {
    examples: ['what restaurants are nearby', 'is there a hospital near the hotel', 'nearest pharmacy', 'atm close by', 'tourist attractions around', 'metro station nearby', 'parks near hotel', 'cafes around'],
    keywords: ['nearby', 'near', 'nearest', 'around', 'close by', 'restaurant', 'hospital', 'pharmacy', 'atm', 'cafe', 'park', 'metro', 'station', 'shopping', 'mall', 'attraction'],
  },
  facilities: {
    examples: ['what are the hotel facilities', 'does the hotel have a pool', 'is there wifi', 'amenities available', 'gym spa parking'],
    keywords: ['facilit', 'amenit', 'pool', 'wifi', 'gym', 'spa', 'parking', 'breakfast'],
  },
  cancellation: {
    examples: ['what is the cancellation policy', 'can I cancel my booking', 'refund if I cancel', 'free cancellation'],
    keywords: ['cancel', 'refund'],
  },
  checkin: {
    examples: ['what time is check in', 'check out time', 'early check in', 'when can I arrive'],
    keywords: ['check-in', 'check in', 'checkin', 'check-out', 'check out', 'checkout', 'arrive'],
  },
  booking_policy: {
    examples: ['how do I book', 'booking policy', 'how does payment work', 'dynamic pricing explained', 'why does the price change', 'how do I make a reservation', 'how to make a booking', 'steps to book a room', 'how do I reserve a room'],
    keywords: ['how to book', 'booking policy', 'payment', 'dynamic', 'how to reserve', 'make a booking', 'make a reservation', 'how do i book', 'steps to book'],
  },
  my_bookings: {
    examples: ['show my bookings', 'my upcoming reservation', 'when is my stay'],
    keywords: ['my booking', 'my reservation', 'my stay', 'my trip'],
  },
  browse: {
    examples: ['show me hotels', 'list all hotels', 'what hotels are available', 'find me a hotel', 'search for hotels', 'which hotels do you have', 'I want to find a hotel', 'hotels in this city', 'show available properties'],
    keywords: ['show me hotels', 'find hotel', 'list hotel', 'search hotel', 'all hotels', 'which hotel'],
  },
  hotel_info: {
    examples: ['tell me about the hotel', 'where is the hotel located', 'hotel address', 'hotel rating and reviews', 'green score of the hotel'],
    keywords: ['about', 'address', 'located', 'location', 'rating', 'green', 'review'],
  },
  reviews: {
    examples: ['what do guests say about this hotel', 'hotel reviews', 'is it well reviewed', 'guest experience at the hotel', 'what do people think of the hotel', 'recent reviews', 'is the hotel good', 'read reviews'],
    keywords: ['guest say', 'people say', 'guest review', 'review', 'guest opinion', 'what do people think', 'is it good', 'guest experience'],
  },
  room_types: {
    examples: ['what room types are available', 'what types of rooms does the hotel have', 'suite vs standard room', 'room options at the hotel', 'do you have a family room', 'deluxe room details', 'standard or deluxe'],
    keywords: ['room type', 'type of room', 'room option', 'suite', 'deluxe room', 'standard room', 'family room', 'room capacity'],
  },
  greeting: {
    examples: ['hello', 'hi there', 'good morning', 'hey', 'thanks', 'thank you'],
    keywords: ['hello', 'hi', 'hey', 'thanks', 'thank'],
  },
};

const NEARBY_CATEGORY_WORDS = {
  restaurant: ['restaurant', 'food', 'eat', 'dinner', 'lunch'],
  cafe: ['cafe', 'coffee'],
  hospital: ['hospital', 'clinic', 'doctor'],
  pharmacy: ['pharmacy', 'chemist', 'medicine'],
  atm: ['atm', 'cash', 'bank'],
  shopping: ['shopping', 'mall', 'market', 'shop'],
  attraction: ['attraction', 'sightseeing', 'museum', 'temple', 'tourist'],
  transport: ['metro', 'station', 'bus', 'train', 'transport', 'bts', 'mrt'],
  park: ['park', 'garden'],
};

const index = new TfidfIndex(Object.fromEntries(Object.entries(INTENTS).map(([k, v]) => [k, v.examples])));
const money = (n) => `${env.currencyCode === 'INR' ? '₹' : `${env.currencyCode} `}${Math.round(n).toLocaleString('en-IN')}`;

// High-priority phrase patterns that override TF-IDF when matched exactly.
const PHRASE_OVERRIDES = {
  browse: ['show me hotels', 'list hotels', 'list all hotels', 'find hotels', 'find me a hotel', 'search hotels', 'all hotels', 'what hotels', 'which hotels', 'show hotels', 'see hotels', 'browse hotels'],
  booking_policy: ['how do i make', 'how to make a booking', 'how to make a reservation', 'how to reserve', 'how do i reserve', 'how do i book', 'steps to book', 'make a booking', 'make a reservation', 'how to book a room'],
  my_bookings: ['my bookings', 'my reservation', 'my upcoming', 'my stay', 'my trip', 'show my'],
  reviews: ['what do guests say', 'what do people say', 'what do people think', 'guest review', 'read review', 'show review', 'is it well reviewed', 'is the hotel good', 'guest experience'],
  room_types: ['room type', 'types of room', 'room option', 'what room', 'type of room', 'suite vs', 'deluxe vs', 'family room', 'room capacity'],
};

/** Hybrid intent classification: direct phrase match → TF-IDF cosine similarity + keyword boost. */
function classify(message) {
  const lower = message.toLowerCase();
  for (const [intent, phrases] of Object.entries(PHRASE_OVERRIDES)) {
    if (phrases.some((p) => lower.includes(p))) return { intent, confidence: 0.95 };
  }
  const scores = index.rank(message).map(({ label, score }) => ({
    label,
    score: score + (INTENTS[label].keywords.some((k) => lower.includes(k)) ? 0.35 : 0),
  })).sort((a, b) => b.score - a.score);
  const top = scores[0];
  return top.score >= 0.2 ? { intent: top.label, confidence: Number(Math.min(1, top.score).toFixed(2)) } : { intent: 'unknown', confidence: Number(top.score.toFixed(2)) };
}

function extractDates(message) {
  const iso = message.match(/\d{4}-\d{2}-\d{2}/g) || [];
  const valid = iso.filter((d) => parseDate(d));
  if (valid.length >= 2) return { checkIn: valid[0], checkOut: valid[1] };
  if (valid.length === 1) return { checkIn: valid[0], checkOut: addDays(valid[0], 1) };
  const lower = message.toLowerCase();
  if (lower.includes('tomorrow')) return { checkIn: addDays(today(), 1), checkOut: addDays(today(), 2) };
  return { checkIn: today(), checkOut: addDays(today(), 1) };
}

async function resolveHotel(message, hotelId) {
  const mentioned = await hotelService.findHotelsByNameMention(message);
  if (mentioned.length) return Hotel.findByPk(mentioned[0].id);
  if (hotelId) return Hotel.findOne({ where: { id: hotelId, isActive: true } });
  return null;
}

/** Removes the hotel's name so words inside it (e.g. "Green") do not influence the intent. */
function withoutHotelName(message, hotel) {
  if (!hotel) return message;
  return hotel.name.split(/\s+/).reduce((m, w) => m.replace(new RegExp(`\\b${w.replace(/[^\w]/g, '')}\\b`, 'ig'), ' '), message);
}

async function askWhichHotel() {
  const hotels = await Hotel.findAll({ attributes: ['name'], limit: 5, order: [['id', 'ASC']] });
  return `Which hotel do you mean? For example: ${hotels.map((h) => h.name).join(', ')}. You can also open a hotel page and ask me there.`;
}

const HANDLERS = {
  async greeting() {
    return 'Hello! I can help with: room availability, prices, room types, guest reviews, nearby places, hotel facilities, check-in/check-out times, cancellation policy, and your bookings. Ask me about a specific hotel or type "show me hotels" to browse.';
  },
  async unknown() {
    return "I didn't quite catch that. Here's what I can help with:\n• Room availability & prices — \"Is Lotus Garden available this weekend?\"\n• Room types — \"What room types does Silom Riverside have?\"\n• Guest reviews — \"What do guests say about Old Town Courtyard?\"\n• Nearby places — \"Restaurants near Lotus Garden Hotel\"\n• Facilities & amenities — \"Does Siam Central Stay have a pool?\"\n• Check-in & check-out times\n• Cancellation policy\n• How to book a room\n• My upcoming bookings\n• Browse all hotels — type \"show me hotels\"\n\nOpen a hotel page and ask me there for hotel-specific answers.";
  },
  async booking_policy() {
    return 'Choose a hotel and room, pick your dates and request a quote. Prices are dynamic: a Q-learning pricing model sets a multiplier (0.8x–1.4x) on the base price depending on demand, rooms remaining and how far ahead you book. The quoted price is locked for '
      + `${env.quoteTtlMinutes} minutes and saved with your booking, so later price changes never affect it.`;
  },
  async my_bookings({ user }) {
    if (!user) return 'Please log in to see your bookings.';
    const upcoming = await Booking.findAll({
      where: { userId: user.id, status: 'CONFIRMED', checkIn: { [Op.gte]: today() } },
      include: [{ model: Room, as: 'room', include: [{ model: Hotel, as: 'hotel', attributes: ['name'] }] }],
      order: [['checkIn', 'ASC']],
      limit: 3,
    });
    if (!upcoming.length) return 'You have no upcoming bookings.';
    return `Your upcoming bookings: ${upcoming.map((b) => `${b.room.hotel.name} (${b.room.roomType}) ${b.checkIn} → ${b.checkOut}, ${money(b.totalPrice)}`).join('; ')}.`;
  },
  async availability({ hotel, message }) {
    if (!hotel) return askWhichHotel();
    const { checkIn, checkOut } = extractDates(message);
    const rooms = await Room.findAll({ where: { hotelId: hotel.id }, order: [['basePrice', 'ASC']] });
    if (!rooms.length) return `${hotel.name} has no rooms listed yet.`;
    const lines = [];
    for (const room of rooms) {
      const cal = await calendarService.getAvailability(room.id, checkIn, checkOut);
      const units = cal.length ? Math.min(...cal.map((c) => c.units_available)) : 0;
      lines.push(`${room.roomType}: ${units > 0 ? `${units} available` : 'sold out'}`);
    }
    return `Availability at ${hotel.name} for ${checkIn} to ${checkOut}: ${lines.join('; ')}. Request a quote on the hotel page for the exact dynamic price.`;
  },
  async price({ hotel }) {
    if (!hotel) return askWhichHotel();
    const rooms = await Room.findAll({ where: { hotelId: hotel.id }, order: [['basePrice', 'ASC']] });
    if (!rooms.length) return `${hotel.name} has no rooms listed yet.`;
    return `Base prices at ${hotel.name}: ${rooms.map((r) => `${r.roomType} ${money(r.basePrice)}/night`).join('; ')}. The final nightly price is dynamic (0.8x–1.4x of base) depending on demand and dates — get a quote for your exact stay.`;
  },
  async nearby({ hotel, message }) {
    if (!hotel) return askWhichHotel();
    const lower = message.toLowerCase();
    const category = Object.keys(NEARBY_CATEGORY_WORDS).find((c) => NEARBY_CATEGORY_WORDS[c].some((w) => lower.includes(w)));
    const radiusKm = 1;
    const pois = await poiService.findNearby({ latitude: hotel.latitude, longitude: hotel.longitude, category: category || 'all', radiusKm });
    if (!pois.length) return `I have no ${category || 'nearby place'} data within ${radiusKm} km of ${hotel.name}.`;
    if (!category) {
      const counts = {};
      pois.forEach((p) => { counts[p.category] = (counts[p.category] || 0) + 1; });
      return `Within ${radiusKm} km of ${hotel.name}: ${Object.entries(counts).map(([c, n]) => `${n} ${c}`).join(', ')}.`;
    }
    const top = pois.slice(0, 3).map((p) => `${p.name} (${(p.distanceKm * 1000).toFixed(0)} m)`).join(', ');
    return `Yes. There ${pois.length === 1 ? 'is 1' : `are ${pois.length}`} ${category} place${pois.length === 1 ? '' : 's'} within ${radiusKm} km of ${hotel.name}. Closest: ${top}.`;
  },
  async facilities({ hotel }) {
    if (!hotel) return askWhichHotel();
    const amenities = hotel.amenities || [];
    return amenities.length ? `${hotel.name} offers: ${amenities.join(', ')}.` : `${hotel.name} has not listed its facilities.`;
  },
  async cancellation({ hotel }) {
    if (!hotel) return 'Free cancellation is allowed until the hotel\'s free-cancellation window before check-in (48 hours at most hotels). Tell me the hotel for its exact policy.';
    return `${hotel.name} offers free cancellation up to ${hotel.freeCancellationHours} hours before check-in (${hotel.checkInTime}). After that, the booking can no longer be cancelled online.`;
  },
  async checkin({ hotel }) {
    if (!hotel) return askWhichHotel();
    return `At ${hotel.name}, check-in is from ${hotel.checkInTime} and check-out is until ${hotel.checkOutTime}.`;
  },
  async browse() {
    const { items } = await hotelService.listHotelSummaries({ pageSize: 20 });
    if (!items.length) return 'No hotels are listed yet. Check back soon.';
    const names = items.slice(0, 8).map((h) => `${h.name} (${h.neighbourhood}, ★${h.starRating}, from ${money(h.minPrice)})`).join('; ');
    return `We have ${items.length} hotel${items.length === 1 ? '' : 's'} available. Here are some options: ${names}. Browse the full list on the Hotels page, or ask me about a specific hotel's prices, availability, facilities or location.`;
  },
  async hotel_info({ hotel }) {
    if (!hotel) return askWhichHotel();
    const [summary] = (await hotelService.listHotelSummaries({ ids: [hotel.id], pageSize: 1 })).items;
    const parts = [`${hotel.name} is in ${hotel.neighbourhood}, ${hotel.city} (${hotel.address}).`];
    if (summary && summary.avgRating) parts.push(`Average guest rating ${summary.avgRating}/5 from ${summary.reviewCount} reviews.`);
    if (summary && summary.greenScore != null) parts.push(`Green score ${Math.round(summary.greenScore)}/100.`);
    return parts.join(' ');
  },
  async reviews({ hotel }) {
    if (!hotel) return askWhichHotel();
    const reviews = await Review.findAll({
      where: { hotelId: hotel.id, moderationStatus: { [Op.ne]: 'HIDDEN' } },
      order: [['createdAt', 'DESC']],
      limit: 100,
      attributes: ['rating', 'sentiment', 'title', 'text'],
      raw: true,
    });
    if (!reviews.length) return `${hotel.name} has no guest reviews yet.`;
    const avg = (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1);
    const sentimentCounts = { Positive: 0, Neutral: 0, Negative: 0 };
    reviews.forEach((r) => { if (sentimentCounts[r.sentiment] !== undefined) sentimentCounts[r.sentiment]++; });
    const aspects = await AspectScore.findAll({ where: { hotelId: hotel.id }, raw: true });
    const topAspects = aspects.sort((a, b) => Number(b.score) - Number(a.score)).slice(0, 3).map((a) => `${a.aspect} (${Number(a.score).toFixed(1)}/5)`);
    const recent = reviews.slice(0, 2).filter((r) => r.title).map((r) => `"${r.title}"`);
    let reply = `${hotel.name} has ${reviews.length} reviews with an average rating of ${avg}/5. `;
    reply += `Sentiment: ${sentimentCounts.Positive} positive, ${sentimentCounts.Neutral} neutral, ${sentimentCounts.Negative} negative. `;
    if (topAspects.length) reply += `Top-rated aspects: ${topAspects.join(', ')}. `;
    if (recent.length) reply += `Recent titles: ${recent.join(', ')}.`;
    return reply;
  },
  async room_types({ hotel }) {
    if (!hotel) return askWhichHotel();
    const rooms = await Room.findAll({ where: { hotelId: hotel.id }, order: [['basePrice', 'ASC']] });
    if (!rooms.length) return `${hotel.name} has no rooms listed yet.`;
    const details = rooms.map((r) => `${r.roomType} — up to ${r.capacity} guest(s), from ${money(r.basePrice)}/night${r.amenities && r.amenities.length ? ` (${r.amenities.slice(0, 3).join(', ')})` : ''}`);
    return `${hotel.name} offers ${rooms.length} room type${rooms.length === 1 ? '' : 's'}: ${details.join('; ')}. Use "Check price" on the hotel page to get a dynamic quote for your dates.`;
  },
};

async function reply({ message, hotelId, user }) {
  const hotel = await resolveHotel(message, hotelId);
  const { intent, confidence } = classify(withoutHotelName(message, hotel));
  const answer = await HANDLERS[intent]({ message, hotel, user });
  return { reply: answer, intent, confidence, hotel: hotel ? { id: hotel.id, name: hotel.name } : null };
}

module.exports = { reply, classify };
