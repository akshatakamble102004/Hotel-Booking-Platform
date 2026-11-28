import { API_ORIGIN } from '../services/api';

const CURRENCY = 'INR';

export function money(value, currency = CURRENCY) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(Number(value));
}

export function pct(value, digits = 1) {
  if (value === null || value === undefined) return '—';
  return `${(Number(value) * 100).toFixed(digits)}%`;
}

export function date(value) {
  if (!value) return '—';
  const d = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function isoDay(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function nightsBetween(a, b) {
  return Math.round((new Date(`${b}T00:00:00`) - new Date(`${a}T00:00:00`)) / 86400000);
}

/** Panoramas uploaded by managers are served by the API; demo panoramas ship with the frontend. */
export function assetUrl(path) {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  if (path.startsWith('/uploads/')) return `${API_ORIGIN}${path}`;
  return path;
}

export const ASPECTS = ['Room & Comfort', 'Staff & Service', 'Cleanliness', 'Food & Dining', 'Location', 'Cost-effectiveness'];
export const INTERESTS = ['food', 'culture', 'history', 'shopping', 'nightlife', 'nature', 'relaxation', 'fitness', 'sightseeing', 'photography', 'family', 'business'];
export const FACILITIES = ['Free WiFi', 'Swimming pool', 'Gym', 'Spa', 'Restaurant', 'Bar', 'Breakfast included', 'Airport shuttle', 'Parking', 'Room service', 'Bicycle rental', 'Co-working space', 'Rooftop garden', 'Laundry service'];
export const ROOM_TYPES = [
  'Standard Room',
  'Deluxe Room',
  'Premium Room',
  'Family Suite',
  'Executive Room',
  'Superior Room',
  'Junior Suite',
  'Presidential Suite',
  'Twin Room',
  'Single Room',
  'Double Room',
  'Accessible Room',
];
/** Options for a room-type dropdown. A room saved with an older type keeps that value selectable. */
export function roomTypeOptions(current) {
  return current && !ROOM_TYPES.includes(current) ? [current, ...ROOM_TYPES] : ROOM_TYPES;
}
export const GREEN_FEATURES = {
  solar_power: 'Solar power', led_lighting: 'LED lighting', smart_hvac: 'Smart HVAC', energy_star_appliances: 'Energy-efficient appliances',
  ev_charging: 'EV charging', low_flow_fixtures: 'Low-flow fixtures', rainwater_harvesting: 'Rainwater harvesting',
  greywater_recycling: 'Greywater recycling', towel_reuse_program: 'Towel reuse programme', plastic_free: 'Plastic-free amenities',
  recycling_program: 'Recycling programme', bicycle_rental: 'Bicycle rental',
};
export const POI_CATEGORIES = {
  all: 'All', restaurant: 'Restaurants', cafe: 'Cafes', hospital: 'Hospitals', pharmacy: 'Pharmacies', shopping: 'Shopping',
  atm: 'ATMs', attraction: 'Attractions', transport: 'Public transport', park: 'Parks',
};
