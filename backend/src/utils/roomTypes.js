/** Room types a manager can choose. Keep in sync with frontend/src/utils/format.js (ROOM_TYPES). */
const ROOM_TYPES = [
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

// Saved by earlier versions of the system; still accepted so existing rooms can be edited.
const LEGACY_ROOM_TYPES = ['Standard', 'Deluxe', 'Suite', 'Family'];

module.exports = { ROOM_TYPES, ACCEPTED_ROOM_TYPES: [...ROOM_TYPES, ...LEGACY_ROOM_TYPES] };
