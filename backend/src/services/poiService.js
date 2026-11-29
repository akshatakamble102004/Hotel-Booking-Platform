const axios = require('axios');
const { Op, QueryTypes } = require('sequelize');
const env = require('../config/env');
const { PoiCache, sequelize } = require('../models');
const { haversineKm, boundingBox } = require('../utils/geo');

const CATEGORIES = ['restaurant', 'cafe', 'hospital', 'pharmacy', 'shopping', 'atm', 'attraction', 'transport', 'park'];
const OSM_REFRESH_HOURS = 24 * 7;

// OpenStreetMap tags queried for each category (Overpass QL).
const OSM_FILTERS = {
  restaurant: ['node["amenity"="restaurant"]'],
  cafe: ['node["amenity"="cafe"]'],
  hospital: ['node["amenity"="hospital"]', 'way["amenity"="hospital"]'],
  pharmacy: ['node["amenity"="pharmacy"]'],
  shopping: ['node["shop"="mall"]', 'way["shop"="mall"]', 'node["shop"="department_store"]', 'node["amenity"="marketplace"]'],
  atm: ['node["amenity"="atm"]'],
  attraction: ['node["tourism"~"attraction|museum|viewpoint|gallery"]', 'way["tourism"~"attraction|museum"]', 'node["amenity"="place_of_worship"]["tourism"]'],
  transport: ['node["railway"="station"]', 'node["public_transport"="station"]', 'node["highway"="bus_stop"]'],
  park: ['way["leisure"="park"]', 'node["leisure"="park"]'],
};

/**
 * The database stores text as WIN1252, so only Latin-script names can be saved. Uses the English name when
 * OpenStreetMap has one; a place with no storable name is skipped.
 */
const LATIN_NAME = /^[ -~ -ſ–—‘’“”…]+$/;
function storableName(tags) {
  const t = tags || {};
  const candidates = [t['name:en'], t.name, t['name:latin']].filter(Boolean);
  return candidates.find((n) => LATIN_NAME.test(n)) || null;
}

function sanitizeTags(tags) {
  if (!tags) return {};
  const safe = {};
  for (const [k, v] of Object.entries(tags)) {
    if (typeof v === 'string' && LATIN_NAME.test(v)) safe[k] = v;
  }
  return safe;
}

/** Maps an OpenStreetMap element to one of our categories (null if it is none of them). */
function categoryOf(tags) {
  const t = tags || {};
  if (t.amenity === 'restaurant') return 'restaurant';
  if (t.amenity === 'cafe') return 'cafe';
  if (t.amenity === 'hospital') return 'hospital';
  if (t.amenity === 'pharmacy') return 'pharmacy';
  if (t.shop === 'mall' || t.shop === 'department_store' || t.amenity === 'marketplace') return 'shopping';
  if (t.amenity === 'atm') return 'atm';
  if (/^(attraction|museum|viewpoint|gallery)$/.test(t.tourism || '') || (t.amenity === 'place_of_worship' && t.tourism)) return 'attraction';
  if (t.railway === 'station' || t.public_transport === 'station' || t.highway === 'bus_stop') return 'transport';
  if (t.leisure === 'park') return 'park';
  return null;
}

// Public Overpass servers; the first is the configured one. Each is tried, with a short backoff, before the next round.
const OVERPASS_SERVERS = [...new Set([env.overpassUrl, 'https://overpass.kumi.systems/api/interpreter'])];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function queryOverpass(body) {
  let lastError = null;
  for (const url of OVERPASS_SERVERS) {
    try {
      return await axios.post(url, `data=${encodeURIComponent(body)}`, {
        timeout: 75000,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'smart-hospitality-demo/1.0' },
      });
    } catch (err) {
      lastError = err;
      await sleep(1000);
    }
  }
  throw lastError;
}

/**
 * One Overpass request for every category in the area, cached for OSM_REFRESH_HOURS per area and radius.
 * The public Overpass servers are slow and limit concurrent requests, so nine parallel requests fail.
 */
const OSM_FETCH_RADIUS_KM = 5;

async function fetchFromOsm(lat, lon) {
  const key = `osm-all:${lat.toFixed(2)}:${lon.toFixed(2)}`;
  const [log] = await sequelize.query('SELECT fetched_at FROM poi_fetch_log WHERE query_key = :key', {
    replacements: { key }, type: QueryTypes.SELECT,
  });
  if (log && Date.now() - new Date(log.fetched_at).getTime() < OSM_REFRESH_HOURS * 3600 * 1000) return;

  const box = boundingBox(lat, lon, OSM_FETCH_RADIUS_KM);
  const bbox = `${box.minLat},${box.minLon},${box.maxLat},${box.maxLon}`;
  const body = [
    `[out:json][timeout:25][bbox:${bbox}];(`,
    'node["amenity"~"restaurant|cafe|hospital|pharmacy|atm"];',
    'way["amenity"="hospital"];',
    'node["shop"~"mall|department_store"];way["shop"="mall"];node["amenity"="marketplace"];',
    'node["tourism"~"attraction|museum|viewpoint|gallery"];way["tourism"~"attraction|museum"];',
    'node["amenity"="place_of_worship"]["tourism"];',
    'node["railway"="station"];node["public_transport"="station"];node["highway"="bus_stop"];',
    'node["leisure"="park"];way["leisure"="park"];',
    ');out center 200;',
  ].join('');
  const res = await queryOverpass(body);
  const rows = (res.data.elements || [])
    .map((el) => {
      const category = categoryOf(el.tags);
      return {
        category,
        name: storableName(el.tags),
        latitude: el.lat ?? (el.center && el.center.lat),
        longitude: el.lon ?? (el.center && el.center.lon),
        metadata: sanitizeTags(el.tags),
        source: 'osm',
        externalId: `osm:${el.type}/${el.id}`,
        fetchedAt: new Date(),
      };
    })
    .filter((r) => r.category && r.name && r.latitude && r.longitude);
  if (rows.length) {
    await PoiCache.bulkCreate(rows, { updateOnDuplicate: ['name', 'latitude', 'longitude', 'metadata', 'fetchedAt'] });
  }
  await sequelize.query(
    `INSERT INTO poi_fetch_log (query_key, fetched_at) VALUES (:key, NOW())
     ON CONFLICT (query_key) DO UPDATE SET fetched_at = NOW()`,
    { replacements: { key } },
  );
}

/**
 * Nearby points of interest. Reads from poi_cache (seeded demo POIs and/or cached OSM results);
 * with ENABLE_EXTERNAL_APIS=true, the cache is filled from the OSM Overpass API first.
 */
async function findNearby({ latitude, longitude, category, radiusKm = 1, limit = 50 }) {
  const categories = category && category !== 'all' ? [category] : CATEGORIES;
  if (env.enableOsmPlaces) {
    await fetchFromOsm(latitude, longitude).catch((err) => console.error('[osm] places lookup failed:', err.code || err.message));
  }
  const box = boundingBox(latitude, longitude, radiusKm);
  const candidates = await PoiCache.findAll({
    where: {
      category: { [Op.in]: categories },
      latitude: { [Op.between]: [box.minLat, box.maxLat] },
      longitude: { [Op.between]: [box.minLon, box.maxLon] },
    },
    limit: 2000,
  });
  // Real OpenStreetMap places replace the demo places wherever they exist for this area.
  const hasReal = candidates.some((p) => p.source === 'osm');
  return candidates
    .filter((p) => !hasReal || p.source === 'osm')
    .map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      latitude: p.latitude,
      longitude: p.longitude,
      metadata: p.metadata,
      source: p.source,
      distanceKm: Number(haversineKm(latitude, longitude, p.latitude, p.longitude).toFixed(3)),
    }))
    .filter((p) => p.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
}

module.exports = { CATEGORIES, findNearby };
