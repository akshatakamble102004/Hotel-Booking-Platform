import { assetUrl } from '../utils/format';

/** Profile photo, or the person's initials on a navy disc when there is no photo. */
export default function Avatar({ src, name, size = 36, className = '' }) {
  const initials = String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  const style = { width: size, height: size, fontSize: Math.round(size * 0.38) };
  const url = src && (src.startsWith('blob:') || src.startsWith('data:') ? src : assetUrl(src));
  return url
    ? <img className={`avatar ${className}`} style={style} src={url} alt="" />
    : <span className={`avatar avatar-initials ${className}`} style={style} aria-hidden="true">{initials}</span>;
}
