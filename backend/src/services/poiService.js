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

async function fetchFromOsm(category, lat, lon, radiusKm) {
  const key = `${category}:${lat.toFixed(2)}:${lon.toFixed(2)}:${Math.ceil(radiusKm)}`;
  const [log] = await sequelize.query('SELECT fetched_at FROM poi_fetch_log WHERE query_key = :key', {
    replacements: { key }, type: QueryTypes.SELECT,
  });
  if (log && Date.now() - new Date(log.fetched_at).getTime() < OSM_REFRESH_HOURS * 3600 * 1000) return;

  const radiusM = Math.round(radiusKm * 1000);
  const body = `[out:json][timeout:20];(${OSM_FILTERS[category]
    .map((f) => `${f}(around:${radiusM},${lat},${lon});`).join('')});out center 100;`;
  const res = await axios.post(env.overpassUrl, `data=${encodeURIComponent(body)}`, {
    timeout: 20000,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'smart-hospitality-demo/1.0' },
  });
  const rows = (res.data.elements || [])
    .map((el) => ({
      category,
      name: (el.tags && (el.tags['name:en'] || el.tags.name)) || null,
      latitude: el.lat ?? (el.center && el.center.lat),
      longitude: el.lon ?? (el.center && el.center.lon),
      metadata: { osmTags: el.tags || {} },
      source: 'osm',
      externalId: `osm:${el.type}/${el.id}`,
      fetchedAt: new Date(),
    }))
    .filter((r) => r.name && r.latitude && r.longitude);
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
  if (env.enableExternalApis) {
    await Promise.all(categories.map((c) => fetchFromOsm(c, latitude, longitude, radiusKm).catch(() => {})));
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
  return candidates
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
