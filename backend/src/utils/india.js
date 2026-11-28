/** Indian states and union territories (for address validation). */
const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
  'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
  'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi',
  'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
];

const PIN_CODE = /^[1-9]\d{5}$/;
// Stored as "+<country code> <number>". Indian mobile numbers: 10 digits starting 6-9.
const PHONE = /^\+\d{1,4} \d{6,14}$/;
const INDIAN_MOBILE = /^\+91 [6-9]\d{9}$/;

/** "+91 98765-43210" / "+919876543210" -> "+91 9876543210" (other formats are returned unchanged). */
function normalizePhone(value) {
  if (typeof value !== 'string') return value;
  const v = value.trim();
  const compactIndian = v.match(/^\+91(\d{10})$/);
  if (compactIndian) return `+91 ${compactIndian[1]}`;
  const m = v.match(/^(\+\d{1,4})[\s-]+([\d\s-]{6,20})$/);
  return m ? `${m[1]} ${m[2].replace(/[\s-]/g, '')}` : v;
}

function validPhone(value) {
  if (!PHONE.test(value)) return false;
  return value.startsWith('+91 ') ? INDIAN_MOBILE.test(value) : true;
}

module.exports = { INDIAN_STATES, PIN_CODE, validPhone, normalizePhone };
