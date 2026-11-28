/*
 * DEMO MODE seed. Creates clearly labelled demo data (is_demo = true) so that every feature
 * F1-F15 can be demonstrated offline. Nothing here is real-world data.
 * Usage: npm run db:seed   (resets the database first; refuses to run when NODE_ENV=production)
 */
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const migrate = require('./migrate');
const {
  sequelize, User, TravellerPreference, KycRequest, Hotel, Room, Booking, BookingNight, Review,
  PoiCache, InventoryItem, Favourite,
} = require('../models');
const { today, addDays, parseDate } = require('../utils/dates');

const load = (f) => JSON.parse(fs.readFileSync(path.join(env.seedDir, f), 'utf8'));

// Deterministic PRNG (mulberry32) so every seed run produces the same demo data.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(20240611);
const pickOne = (arr) => arr[Math.floor(rand() * arr.length)];
const between = (min, max) => min + rand() * (max - min);
const gauss = () => Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
const shuffle = (arr) => arr.map((x) => [rand(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);

const SEASON = [1.35, 1.3, 1.1, 0.9, 0.8, 0.7, 0.65, 0.65, 0.75, 1.1, 1.3, 1.4]; // India high season Oct-Mar, lean Jun-Aug
const CHANNELS = [['OTA', 0.45], ['Direct', 0.3], ['Travel Agent', 0.1], ['Corporate', 0.1], ['Group', 0.05]];
const CHANNEL_CANCEL = { OTA: 0.08, Direct: -0.05, 'Travel Agent': 0.02, Corporate: -0.06, Group: 0.1 };

function weightedChannel() {
  let r = rand();
  for (const [c, w] of CHANNELS) { if ((r -= w) <= 0) return c; }
  return 'Direct';
}

// A tiny, valid PDF labelled as demo, used as sample KYC documents.
function demoPdf(label) {
  const text = `DEMO DOCUMENT - NOT A REAL ${label}`;
  const stream = `BT /F1 18 Tf 50 750 Td (${text}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = objs.map((o, i) => { const off = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return off; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

function writeDemoDoc(label) {
  fs.mkdirSync(env.kycDir, { recursive: true });
  const name = `demo-${label.toLowerCase().replace(/\W+/g, '-')}-${Math.floor(rand() * 1e9)}.pdf`;
  fs.writeFileSync(path.join(env.kycDir, name), demoPdf(label));
  return name;
}

async function createUsers(passwordHash) {
  const base = { passwordHash, isDemo: true, emailVerified: true };
  const users = {
    admin: await User.create({ ...base, name: 'Demo Admin', email: 'admin@demo.local', role: 'ADMIN' }),
    manager: await User.create({ ...base, name: 'Demo Manager', email: 'manager@demo.local', role: 'MANAGER', managerStatus: 'APPROVED', phone: '+66 2000 0001' }),
    manager2: await User.create({ ...base, name: 'Demo Manager Two', email: 'manager2@demo.local', role: 'MANAGER', managerStatus: 'APPROVED', phone: '+66 2000 0002' }),
    pending: await User.create({ ...base, name: 'Pending Manager', email: 'pending.manager@demo.local', role: 'MANAGER', managerStatus: 'PENDING', phone: '+66 2000 0003' }),
    fresh: await User.create({ ...base, name: 'New Manager', email: 'new.manager@demo.local', role: 'MANAGER', managerStatus: 'PENDING' }),
    traveller: await User.create({ ...base, name: 'Demo Traveller', email: 'traveller@demo.local', role: 'TRAVELLER', phone: '+91 90000 00001' }),
    newTraveller: await User.create({ ...base, name: 'New Traveller', email: 'newtraveller@demo.local', role: 'TRAVELLER' }),
  };
  const guestRows = Array.from({ length: 40 }, (_, i) => ({
    ...base, name: `Demo Guest ${String(i + 1).padStart(2, '0')}`, email: `guest${String(i + 1).padStart(2, '0')}@demo.local`, role: 'TRAVELLER',
  }));
  users.guests = await User.bulkCreate(guestRows, { returning: true });
  return users;
}

async function createKyc(users) {
  for (const [m, status] of [[users.manager, 'APPROVED'], [users.manager2, 'APPROVED'], [users.pending, 'PENDING']]) {
    await KycRequest.create({
      managerId: m.id,
      fullName: m.name,
      phone: m.phone,
      businessName: `${m.name} Hospitality Co. (demo)`,
      propertyAddress: 'Demo address, Bangkok',
      idDocument: writeDemoDoc('ID'),
      idDocumentMime: 'application/pdf',
      propertyDocument: writeDemoDoc('PROPERTY DOCUMENT'),
      propertyDocumentMime: 'application/pdf',
      status,
      reviewedBy: status === 'PENDING' ? null : users.admin.id,
      reviewReason: status === 'PENDING' ? null : 'Demo approval',
      reviewedAt: status === 'PENDING' ? null : new Date(),
    });
  }
}

async function createHotels(users, fixtures) {
  const hotels = [];
  for (const h of fixtures.hotels) {
    const hotel = await Hotel.create({
      managerId: users[h.manager].id,
      name: h.name, description: h.description, address: h.address, city: h.city,
      latitude: h.latitude, longitude: h.longitude, neighbourhood: h.neighbourhood, starRating: h.starRating,
      amenities: h.amenities, greenInformation: h.green,
      imageUrl: `/panoramas/demo-cover-${h.cover}.jpg`,
      panoramaUrl: `/panoramas/demo-${h.panorama}.jpg`,
      isDemo: true,
    });
    const rooms = [];
    for (const r of h.rooms) {
      rooms.push(await Room.create({
        hotelId: hotel.id, roomType: r.roomType, capacity: r.capacity, basePrice: r.basePrice, totalUnits: r.totalUnits,
        amenities: r.amenities, description: `${r.roomType} room at ${h.name}.`, panoramaUrl: `/panoramas/demo-${r.panorama}.jpg`,
      }));
    }
    hotels.push({ fixture: h, hotel, rooms });
  }
  await sequelize.query(
    `INSERT INTO room_calendar (room_id, date, units_available)
     SELECT r.id, d::date, r.total_units FROM rooms r, generate_series(:from::date, :to::date, interval '1 day') d
     ON CONFLICT DO NOTHING`,
    { replacements: { from: today(), to: addDays(today(), 365) } },
  );
  return hotels;
}

async function createPois(hotels) {
  const { categories } = load('pois.json');
  const rows = [];
  for (const { hotel } of hotels) {
    for (const [category, spec] of Object.entries(categories)) {
      const names = shuffle(spec.names);
      for (let i = 0; i < spec.count; i += 1) {
        const distKm = category === 'transport' && i === 0 ? between(0.15, 0.6) : between(0.08, 2.2);
        const angle = rand() * 2 * Math.PI;
        const lat = hotel.latitude + (distKm / 111.32) * Math.sin(angle);
        const lon = hotel.longitude + (distKm / (111.32 * Math.cos((hotel.latitude * Math.PI) / 180))) * Math.cos(angle);
        const baseName = names[i % names.length];
        const isIndoorAttraction = category === 'attraction' && /Museum|Gallery|Art Space/.test(baseName);
        rows.push({
          category,
          name: `${baseName} ${hotel.neighbourhood}`,
          latitude: lat,
          longitude: lon,
          source: 'demo',
          metadata: {
            demo: true,
            priceLevel: pickOne(spec.priceLevels),
            indoor: category === 'attraction' ? isIndoorAttraction : spec.indoor,
            subtype: isIndoorAttraction ? 'museum' : category,
            interests: spec.interests,
          },
        });
      }
    }
  }
  await PoiCache.bulkCreate(rows);
  return rows.length;
}

function polarityFor(aspectQuality, rating) {
  const s = 0.5 * aspectQuality + 0.5 * ((rating - 1) / 4) + gauss() * 0.08;
  if (s > 0.62) return 'positive';
  if (s < 0.45) return 'negative';
  return 'neutral';
}

async function createReviews(hotels, users) {
  const phrases = load('review_phrases.json');
  const aspects = Object.keys(phrases).filter((k) => !['_note', 'sustainability', 'titles'].includes(k));
  const rows = [];
  const traveller = users.traveller;
  for (const { hotel, fixture } of hotels) {
    const q = fixture.quality;
    const meanQ = Object.values(q).reduce((s, x) => s + x, 0) / aspects.length;
    const greenCount = Object.values(fixture.green).filter(Boolean).length;
    const authors = shuffle(users.guests).slice(0, 30);
    authors.forEach((author, idx) => {
      let rating = Math.max(1, Math.min(5, Math.round(1 + 4 * (meanQ + gauss() * 0.17))));
      const chosen = shuffle(aspects).slice(0, 2 + Math.floor(rand() * 3));
      let polarities = chosen.map((a) => polarityFor(q[a], rating));
      // ~5% deliberately inconsistent reviews (text contradicts the star rating) to demo moderation.
      const inconsistent = rand() < 0.05;
      if (inconsistent) {
        const positiveText = rand() < 0.5;
        polarities = chosen.map(() => (positiveText ? 'positive' : 'negative'));
        rating = positiveText ? 1 : 5;
      }
      const sentences = chosen.map((a, i) => pickOne(phrases[a][polarities[i]]));
      if (greenCount >= 8 && rand() < 0.3) sentences.push(pickOne(phrases.sustainability.positive));
      if (greenCount <= 2 && rand() < 0.15) sentences.push(pickOne(phrases.sustainability.negative));
      const tone = rating >= 4 ? 'positive' : rating === 3 ? 'neutral' : 'negative';
      rows.push({
        hotelId: hotel.id,
        userId: author.id,
        rating,
        title: pickOne(phrases.titles[tone]),
        text: sentences.join(' '),
        isDemo: true,
        createdAt: new Date(Date.now() - (idx + 1) * between(2, 9) * 86400000),
      });
    });
  }
  // The demo traveller has rated three hotels, so collaborative filtering applies to them (not cold start).
  [[0, 5, 'Spotless room, friendly staff and a great location near the Skytrain. Excellent value for money.'],
    [3, 4, 'Charming riverside inn, the staff were incredibly helpful and the Thai breakfast was delicious.'],
    [6, 2, 'The location is convenient but the room was noisy and the bathroom was not clean.']]
    .forEach(([i, rating, text]) => rows.push({ hotelId: hotels[i].hotel.id, userId: traveller.id, rating, title: 'My stay', text, isDemo: true }));
  await Review.bulkCreate(rows);
  return rows.length;
}

/** ~2 years of historical bookings (completed/cancelled) for manager analytics and the demand model. */
async function createHistoricalBookings(hotels, users) {
  const rows = [];
  const start = today();
  const firstWeek = addDays(start, -728);
  for (const { rooms } of hotels) {
    for (const room of rooms) {
      for (let w = 0; w < 104; w += 1) {
        const weekStart = addDays(firstWeek, w * 7);
        const month = parseDate(weekStart).getUTCMonth();
        const trend = 1 + 0.06 * (w / 52);
        const lambda = room.totalUnits * 0.85 * SEASON[month] * trend;
        const count = Math.max(0, Math.round(lambda * between(0.8, 1.2)));
        for (let k = 0; k < count; k += 1) {
          const checkIn = addDays(weekStart, Math.floor(rand() * 7));
          if (checkIn >= start) continue;
          const nights = 1 + Math.floor(rand() * rand() * 6);
          const lead = Math.min(300, Math.floor(-Math.log(rand() || 1e-9) * 35));
          const channel = weightedChannel();
          const pCancel = Math.min(0.75, Math.max(0.03, 0.17 + Math.min(0.3, lead * 0.0025) + CHANNEL_CANCEL[channel]));
          const mult = Math.max(0.8, Math.min(1.4, SEASON[month] * between(0.85, 1.1)));
          const nightly = Math.round(Number(room.basePrice) * mult);
          const createdAt = new Date(parseDate(checkIn).getTime() - lead * 86400000 - Math.floor(rand() * 86400000));
          rows.push({
            userId: pickOne(users.guests).id,
            roomId: room.id,
            checkIn,
            checkOut: addDays(checkIn, nights),
            guests: 1 + Math.floor(rand() * room.capacity),
            nightlyPrice: nightly,
            totalPrice: nightly * nights,
            status: rand() < pCancel ? 'CANCELLED' : 'COMPLETED',
            channel,
            pricingDetails: { demo: true },
            isDemo: true,
            createdAt,
            cancelledAt: null,
          });
        }
      }
    }
  }
  // Past stays of the demo traveller at the hotels they reviewed.
  [[0, 120, 3], [3, 60, 2], [6, 30, 2]].forEach(([h, daysAgo, nights]) => {
    const room = hotels[h].rooms[0];
    const checkIn = addDays(start, -daysAgo);
    rows.push({
      userId: users.traveller.id, roomId: room.id, checkIn, checkOut: addDays(checkIn, nights), guests: 2,
      nightlyPrice: Number(room.basePrice), totalPrice: Number(room.basePrice) * nights, status: 'COMPLETED',
      channel: 'Direct', pricingDetails: { demo: true }, isDemo: true, createdAt: new Date(parseDate(checkIn).getTime() - 20 * 86400000),
    });
  });
  for (let i = 0; i < rows.length; i += 2000) {
    await Booking.bulkCreate(rows.slice(i, i + 2000));
  }
  return rows.length;
}

/** Future confirmed bookings over the next 90 days; inventory is decremented to match. */
async function createFutureBookings(hotels, users) {
  const start = today();
  const booked = {};
  const bookings = [];
  const addBooking = (user, room, checkIn, nights, channel) => {
    const dates = Array.from({ length: nights }, (_, i) => addDays(checkIn, i));
    const key = (d) => `${room.id}:${d}`;
    if (dates.some((d) => (booked[key(d)] || 0) >= room.totalUnits)) return false;
    dates.forEach((d) => { booked[key(d)] = (booked[key(d)] || 0) + 1; });
    const mult = [0.9, 1.0, 1.0, 1.1, 1.2][Math.floor(rand() * 5)];
    const nightly = Math.round(Number(room.basePrice) * mult);
    bookings.push({
      row: {
        userId: user.id, roomId: room.id, checkIn, checkOut: addDays(checkIn, nights), guests: Math.min(room.capacity, 2),
        nightlyPrice: nightly, totalPrice: nightly * nights, status: 'CONFIRMED', channel,
        pricingDetails: { demo: true }, isDemo: true,
        createdAt: new Date(Date.now() - Math.floor(rand() * 20) * 86400000),
      },
      nights: dates.map((d) => ({ date: d, price: nightly, multiplier: mult })),
    });
    return true;
  };

  // Demo traveller: one upcoming stay in 3 weeks (still inside the free-cancellation window).
  addBooking(users.traveller, hotels[1].rooms[0], addDays(start, 21), 3, 'Direct');
  for (const { rooms } of hotels) {
    for (const room of rooms) {
      for (let d = 1; d < 90; d += 1) {
        const date = addDays(start, d);
        const month = parseDate(date).getUTCMonth();
        const fill = room.totalUnits * SEASON[month] * 0.55 * Math.exp(-d / 45);
        const arrivals = Math.round(fill * between(0.2, 0.6));
        for (let k = 0; k < arrivals; k += 1) addBooking(pickOne(users.guests), room, date, 1 + Math.floor(rand() * 3), weightedChannel());
      }
    }
  }
  for (const b of bookings) {
    const created = await Booking.create(b.row);
    await BookingNight.bulkCreate(b.nights.map((n) => ({ ...n, bookingId: created.id })));
  }
  await sequelize.query(`
    UPDATE room_calendar c SET units_available = r.total_units - x.cnt
    FROM (SELECT b.room_id, n.date, COUNT(*)::int AS cnt FROM booking_nights n JOIN bookings b ON b.id = n.booking_id
          WHERE b.status = 'CONFIRMED' GROUP BY b.room_id, n.date) x
    JOIN rooms r ON r.id = x.room_id
    WHERE c.room_id = x.room_id AND c.date = x.date`);
  return bookings.length;
}

async function createInventory(hotels) {
  const templates = load('inventory.json');
  const rows = [];
  for (const { hotel } of hotels) {
    for (const scope of ['HOTEL', 'RESTAURANT']) {
      for (const t of templates[scope]) {
        const jitter = between(0.85, 1.15);
        rows.push({
          hotelId: hotel.id, scope, name: t.name, category: t.category, unit: t.unit,
          quantity: Math.round(t.quantity * jitter), reorderLevel: t.reorderLevel,
          expiryDate: t.expiryInDays === undefined ? null : addDays(today(), t.expiryInDays),
        });
      }
    }
  }
  await InventoryItem.bulkCreate(rows);
  return rows.length;
}

async function seed() {
  if (env.isProduction) throw new Error('Refusing to seed demo data when NODE_ENV=production');
  const password = process.env.DEMO_PASSWORD;
  if (!password || password.length < 8) throw new Error('Set DEMO_PASSWORD (min 8 chars) in .env to seed demo accounts');

  await migrate({ reset: true, quiet: true });
  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
  const users = await createUsers(passwordHash);
  await createKyc(users);
  const hotels = await createHotels(users, load('hotels.json'));
  const pois = await createPois(hotels);
  const reviews = await createReviews(hotels, users);
  const history = await createHistoricalBookings(hotels, users);
  const future = await createFutureBookings(hotels, users);
  const inventory = await createInventory(hotels);

  await TravellerPreference.create({
    userId: users.traveller.id, budgetMin: 2500, budgetMax: 6000, preferredArea: 'Watthana', roomType: 'Deluxe',
    facilities: ['Swimming pool', 'Free WiFi', 'Gym'], interests: ['food', 'culture', 'shopping'],
    aspectWeights: { Cleanliness: 5, Location: 4, 'Staff & Service': 3, 'Room & Comfort': 3, 'Food & Dining': 2, 'Cost-effectiveness': 3 },
    travellers: 2, tripDuration: 4,
  });
  await Favourite.bulkCreate([{ userId: users.traveller.id, hotelId: hotels[0].hotel.id }, { userId: users.traveller.id, hotelId: hotels[5].hotel.id }]);

  return { hotels: hotels.length, pois, reviews, history, future, inventory };
}

if (require.main === module) {
  (async () => {
    const counts = await seed();
    console.log('Demo data seeded:', counts);
    try {
      const { refreshAll } = require('../jobs/refresh');
      await refreshAll();
    } catch (err) {
      console.warn(`\nML-derived data (review sentiment, aspect scores, green scores, growth) not computed yet: ${err.message}`);
      console.warn('Start the ML service and run: npm run jobs:refresh');
    }
    await sequelize.close();
  })().catch((err) => { console.error(err.message); process.exit(1); });
}

module.exports = seed;
