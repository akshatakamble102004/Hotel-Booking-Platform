const axios = require('axios');
const env = require('../config/env');

// Offline fallback: fixed-date Thai public holidays only (lunar holidays such as Makha Bucha
// move every year and are therefore omitted). Used when ENABLE_EXTERNAL_APIS=false or the API fails.
const FIXED_DATE_HOLIDAYS = [
  ['01-01', "New Year's Day"],
  ['04-06', 'Chakri Memorial Day'],
  ['04-13', 'Songkran Festival'],
  ['04-14', 'Songkran Festival'],
  ['04-15', 'Songkran Festival'],
  ['05-01', 'National Labour Day'],
  ['05-04', 'Coronation Day'],
  ['06-03', "Queen Suthida's Birthday"],
  ['07-28', "King Vajiralongkorn's Birthday"],
  ['08-12', "The Queen Mother's Birthday / Mother's Day"],
  ['10-13', 'King Bhumibol Memorial Day'],
  ['10-23', 'Chulalongkorn Day'],
  ['12-05', "King Bhumibol's Birthday / Father's Day"],
  ['12-10', 'Constitution Day'],
  ['12-31', "New Year's Eve"],
];

const cache = new Map(); // year -> { source, holidays }

function fallback(year) {
  return {
    source: 'fixed-date list (offline)',
    holidays: FIXED_DATE_HOLIDAYS.map(([md, name]) => ({ date: `${year}-${md}`, name })),
  };
}

async function getHolidays(year) {
  if (cache.has(year)) return cache.get(year);
  let result = fallback(year);
  if (env.enableExternalApis) {
    try {
      const res = await axios.get(`${env.holidayUrl}/${year}/${env.holidayCountry}`, { timeout: 5000 });
      result = { source: 'Nager.Date API', holidays: res.data.map((h) => ({ date: h.date, name: h.localName || h.name })) };
    } catch {
      // keep fallback
    }
  }
  cache.set(year, result);
  return result;
}

/** Map of 'YYYY-MM-DD' -> holiday name covering every year touched by the dates. */
async function holidayMapFor(dates) {
  const years = [...new Set(dates.map((d) => Number(d.slice(0, 4))))];
  const results = await Promise.all(years.map(getHolidays));
  const map = {};
  results.forEach((r) => r.holidays.forEach((h) => { map[h.date] = h.name; }));
  return { map, source: results[0] ? results[0].source : fallback(0).source };
}

module.exports = { getHolidays, holidayMapFor };
