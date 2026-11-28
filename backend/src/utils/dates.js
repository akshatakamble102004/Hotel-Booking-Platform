/** Date helpers working on 'YYYY-MM-DD' strings in UTC, so nights never shift with server timezone. */
const DAY_MS = 24 * 60 * 60 * 1000;

function toDateString(d) {
  return new Date(d).toISOString().slice(0, 10);
}

function today() {
  return toDateString(Date.now());
}

function parseDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || toDateString(d) !== s ? null : d;
}

function addDays(s, n) {
  return toDateString(parseDate(s).getTime() + n * DAY_MS);
}

function diffDays(from, to) {
  return Math.round((parseDate(to) - parseDate(from)) / DAY_MS);
}

/** Every night of a stay: check-in inclusive, check-out exclusive. */
function nightsBetween(checkIn, checkOut) {
  const nights = [];
  for (let d = checkIn; d < checkOut; d = addDays(d, 1)) nights.push(d);
  return nights;
}

module.exports = { DAY_MS, toDateString, today, parseDate, addDays, diffDays, nightsBetween };
