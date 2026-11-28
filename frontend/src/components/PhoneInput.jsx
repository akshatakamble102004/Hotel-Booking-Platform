import { DIAL_CODES } from '../utils/geo';

/** Country calling code + number. Value is { code, number }. */
export default function PhoneInput({ value, onChange, id, disabled }) {
  return (
    <div className="phone-input">
      <select aria-label="Country code" value={value.code} disabled={disabled} onChange={(e) => onChange({ ...value, code: e.target.value })}>
        {DIAL_CODES.map(([code, name]) => <option key={code + name} value={code}>{code} · {name}</option>)}
      </select>
      <input
        id={id} inputMode="tel" autoComplete="tel-national" placeholder={value.code === '+91' ? '98765 43210' : 'Phone number'}
        value={value.number} disabled={disabled}
        onChange={(e) => onChange({ ...value, number: e.target.value.replace(/[^\d]/g, '').slice(0, 14) })}
      />
    </div>
  );
}
