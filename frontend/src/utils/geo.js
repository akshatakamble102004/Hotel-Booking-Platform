/** Countries (ISO 3166-1 alpha-2), names from the browser's Intl data; India first for this platform. */
const CODES = ('AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI FR GF PF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT VA HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW').split(' ');

let names;
try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch { names = null; }
export const countryName = (code) => (code ? ((names && names.of(code)) || code) : '');

export const COUNTRIES = CODES
  .map((code) => ({ code, name: countryName(code) }))
  .sort((a, b) => (a.code === 'IN' ? -1 : b.code === 'IN' ? 1 : a.name.localeCompare(b.name)));

/** Calling codes offered in the phone field (India first). */
export const DIAL_CODES = [
  ['+91', 'India'], ['+1', 'United States / Canada'], ['+44', 'United Kingdom'], ['+61', 'Australia'], ['+971', 'United Arab Emirates'],
  ['+65', 'Singapore'], ['+66', 'Thailand'], ['+60', 'Malaysia'], ['+977', 'Nepal'], ['+94', 'Sri Lanka'], ['+880', 'Bangladesh'],
  ['+49', 'Germany'], ['+33', 'France'], ['+39', 'Italy'], ['+34', 'Spain'], ['+31', 'Netherlands'], ['+81', 'Japan'], ['+86', 'China'],
  ['+82', 'South Korea'], ['+7', 'Russia'], ['+27', 'South Africa'], ['+966', 'Saudi Arabia'], ['+974', 'Qatar'], ['+64', 'New Zealand'],
];

export const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur',
  'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
  'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi',
  'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
];

export const GENDERS = [
  ['MALE', 'Male'], ['FEMALE', 'Female'], ['NON_BINARY', 'Non-binary'], ['PREFER_NOT_TO_SAY', 'Prefer not to say'], ['OTHER', 'Other'],
];

/** "+91 9876543210" -> { code: '+91', number: '9876543210' } */
export function splitPhone(phone) {
  const m = String(phone || '').match(/^(\+\d{1,4})\s*(.*)$/);
  return m ? { code: m[1], number: m[2].replace(/\D/g, '') } : { code: '+91', number: String(phone || '').replace(/\D/g, '') };
}

/** Client-side check mirroring the server rules. Returns an error message or null. */
export function phoneError(code, number, { required = false } = {}) {
  if (!number) return required ? 'Phone number is required' : null;
  if (code === '+91') return /^[6-9]\d{9}$/.test(number) ? null : 'Enter a 10-digit Indian mobile number starting with 6-9';
  return /^\d{6,14}$/.test(number) ? null : 'Enter a valid phone number';
}

export const joinPhone = (code, number) => (number ? `${code} ${number}` : '');
