const axios = require('axios');
const env = require('../config/env');
const { parseDate, diffDays, today, addDays } = require('../utils/dates');

// Offline fallback: approximate monthly climate normals for Bangkok (the demo city).
// Clearly reported as "seasonal climate normal", never as a forecast.
const MONTHLY_NORMALS = [
  { rain: 10, max: 32, min: 22 }, { rain: 15, max: 33, min: 24 }, { rain: 20, max: 34, min: 25 },
  { rain: 30, max: 35, min: 26 }, { rain: 55, max: 34, min: 26 }, { rain: 60, max: 33, min: 26 },
  { rain: 60, max: 33, min: 25 }, { rain: 65, max: 33, min: 25 }, { rain: 75, max: 32, min: 25 },
  { rain: 60, max: 32, min: 25 }, { rain: 30, max: 32, min: 24 }, { rain: 10, max: 31, min: 22 },
];

function describe(rainProbability) {
  if (rainProbability >= 60) return 'Rain likely';
  if (rainProbability >= 35) return 'Chance of showers';
  return 'Mostly dry';
}

function normalFor(date) {
  const n = MONTHLY_NORMALS[parseDate(date).getUTCMonth()];
  return {
    date, maxTempC: n.max, minTempC: n.min, rainProbability: n.rain,
    summary: describe(n.rain), rainy: n.rain >= 60, source: 'seasonal climate normal (offline)',
  };
}

/** Daily weather for the trip. Open-Meteo covers ~16 days ahead; later days use climate normals. */
async function getDailyWeather(latitude, longitude, startDate, days) {
  const dates = Array.from({ length: days }, (_, i) => addDays(startDate, i));
  const result = Object.fromEntries(dates.map((d) => [d, normalFor(d)]));
  const lastForecastDay = addDays(today(), 15);
  if (env.enableExternalApis && startDate <= lastForecastDay && diffDays(today(), startDate) >= 0) {
    try {
      const res = await axios.get(env.weatherUrl, {
        timeout: 6000,
        params: {
          latitude, longitude, timezone: 'auto',
          daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max',
          start_date: startDate,
          end_date: dates[dates.length - 1] < lastForecastDay ? dates[dates.length - 1] : lastForecastDay,
        },
      });
      const d = res.data.daily;
      d.time.forEach((date, i) => {
        const rain = d.precipitation_probability_max[i] ?? 0;
        result[date] = {
          date, maxTempC: d.temperature_2m_max[i], minTempC: d.temperature_2m_min[i], rainProbability: rain,
          summary: describe(rain), rainy: rain >= 60, source: 'Open-Meteo forecast',
        };
      });
    } catch {
      // keep normals
    }
  }
  return dates.map((d) => result[d]);
}

module.exports = { getDailyWeather };
