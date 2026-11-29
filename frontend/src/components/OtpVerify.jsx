import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../services/api';
import Icon from './Icon';

/** ak******@gmail.com — enough to recognise the address without showing all of it. */
export function maskEmail(email) {
  const [local, domain] = String(email).split('@');
  if (!domain) return email;
  const keep = local.length > 4 ? 2 : 1;
  return `${local.slice(0, keep)}${'*'.repeat(Math.max(local.length - keep, 4))}@${domain}`;
}

const LENGTH = 6;
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Six-box OTP entry used for registration and for changing an email address.
 * `verify(code)` and `resend()` call the backend; the code is checked only there and never goes in a URL.
 */
export default function OtpVerify({
  email, expiresInSeconds = 300, resendInSeconds = 60, verify, resend, onVerified, onBack,
  backLabel = '← Use a different email', title = 'Verify your email address', submitLabel = 'Verify email',
}) {
  const [digits, setDigits] = useState(Array(LENGTH).fill(''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState(null);
  const [cooldown, setCooldown] = useState(resendInSeconds);
  const [expiresIn, setExpiresIn] = useState(expiresInSeconds);
  const [sending, setSending] = useState(false);
  const refs = useRef([]);
  const code = digits.join('');

  useEffect(() => { if (refs.current[0]) refs.current[0].focus(); }, []);
  // One ticking clock for both the resend cooldown and the code expiry.
  useEffect(() => {
    const t = setInterval(() => {
      setCooldown((c) => (c > 0 ? c - 1 : 0));
      setExpiresIn((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, []);

  const focus = (i) => { const el = refs.current[Math.max(0, Math.min(LENGTH - 1, i))]; if (el) { el.focus(); el.select(); } };

  function fillFrom(i, text) {
    const clean = text.replace(/\D/g, '').slice(0, LENGTH - i);
    if (!clean) return;
    const next = [...digits];
    clean.split('').forEach((d, k) => { next[i + k] = d; });
    setDigits(next);
    focus(i + clean.length);
  }

  function onChange(i, value) {
    const clean = value.replace(/\D/g, '');
    if (clean.length > 1) { fillFrom(i, clean); return; } // autofill / fast typing
    const next = [...digits];
    next[i] = clean;
    setDigits(next);
    if (clean) focus(i + 1);
  }

  function onKeyDown(i, e) {
    if (e.key === 'Backspace') {
      // Clear this box; if it is already empty, clear the previous box and move there.
      const target = digits[i] ? i : Math.max(0, i - 1);
      const next = [...digits];
      next[target] = '';
      setDigits(next);
      focus(target);
      e.preventDefault();
    } else if (e.key === 'ArrowLeft') { focus(i - 1); e.preventDefault(); } else if (e.key === 'ArrowRight') { focus(i + 1); e.preventDefault(); }
  }

  async function submit(e) {
    e.preventDefault();
    if (code.length !== LENGTH) { setError('Enter all 6 digits of the code.'); return; }
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const result = await verify(code);
      onVerified(result);
    } catch (err) {
      setError(errorMessage(err));
      setDigits(Array(LENGTH).fill(''));
      focus(0);
    } finally {
      setBusy(false);
    }
  }

  async function doResend() {
    setSending(true);
    setError(null);
    setInfo(null);
    try {
      const res = await resend();
      setCooldown(res.resendInSeconds || 60);
      setExpiresIn(res.expiresInSeconds || 300);
      setDigits(Array(LENGTH).fill(''));
      setInfo(`A new code was sent to ${maskEmail(email)}. The previous code no longer works.`);
      focus(0);
    } catch (err) {
      const retry = err.response && err.response.data && err.response.data.retryAfterSeconds;
      if (retry) setCooldown(retry);
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <form className="stack otp" onSubmit={submit} noValidate>
      <div className="otp-icon" aria-hidden="true"><Icon name="mail" /></div>
      <div>
        <h2 style={{ marginBottom: '0.35rem' }}>{title}</h2>
        <p className="muted" style={{ margin: 0 }}>We&apos;ve sent a 6-digit verification code to</p>
        <p style={{ margin: 0, fontWeight: 700, color: 'var(--navy)' }}>{maskEmail(email)}</p>
      </div>
      {error && <div className="notice danger" role="alert">{error}</div>}
      {info && <div className="notice success" role="status">{info}</div>}
      <div className="otp-boxes" role="group" aria-label="6-digit verification code">
        {digits.map((d, i) => (
          <input
            // eslint-disable-next-line react/no-array-index-key
            key={i}
            ref={(el) => { refs.current[i] = el; }}
            aria-label={`Digit ${i + 1}`}
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            maxLength={LENGTH}
            value={d}
            disabled={busy}
            className={d ? 'filled' : ''}
            onChange={(e) => onChange(i, e.target.value)}
            onKeyDown={(e) => onKeyDown(i, e)}
            onFocus={(e) => e.target.select()}
            onPaste={(e) => { e.preventDefault(); fillFrom(i, e.clipboardData.getData('text')); }}
          />
        ))}
      </div>
      <small className={expiresIn === 0 ? 'error-text' : 'muted'} style={{ textAlign: 'center' }}>
        {expiresIn > 0 ? <>Code expires in <b className="mono">{mmss(expiresIn)}</b></> : 'This code has expired — request a new one below.'}
      </small>
      <button type="submit" className="btn" disabled={busy || code.length !== LENGTH}>
        {busy ? <><span className="spinner sm" style={{ borderTopColor: '#fff' }} /> Verifying…</> : submitLabel}
      </button>
      <div className="otp-foot">
        <span className="muted">Didn&apos;t receive the code?</span>{' '}
        {cooldown > 0
          ? <span className="muted">Resend code in <b className="mono">{cooldown}s</b></span>
          : <button type="button" className="link-btn" onClick={doResend} disabled={sending}>{sending ? 'Sending…' : 'Resend code'}</button>}
      </div>
      {onBack && <button type="button" className="btn ghost sm" style={{ alignSelf: 'center' }} onClick={onBack}>{backLabel}</button>}
    </form>
  );
}
