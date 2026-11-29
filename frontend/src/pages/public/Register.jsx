import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { homePathFor, useAuth } from '../../context/AuthContext';
import { authApi, errorMessage } from '../../services/api';
import { Field } from '../../components/ui';
import OtpVerify from '../../components/OtpVerify';
import PhoneInput from '../../components/PhoneInput';
import Avatar from '../../components/Avatar';
import { joinPhone, phoneError } from '../../utils/geo';
import Icon from '../../components/Icon';

// The verified email + its short-lived registration token survive a page refresh in this tab only.
const STORE = 'shms_registration';
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_MB = 2;
const ROLES = [['TRAVELLER', 'I am travelling', 'luggage'], ['MANAGER', 'I manage a hotel', 'hotel']];

function loadSaved() {
  try {
    const s = JSON.parse(sessionStorage.getItem(STORE) || 'null');
    return s && s.expiresAt > Date.now() ? s : null;
  } catch { return null; }
}

function Steps({ step }) {
  const items = ['Email', 'Verify', 'Your details'];
  return (
    <ol className="steps" aria-label="Registration progress">
      {items.map((label, i) => (
        <li key={label} className={i + 1 < step ? 'done' : i + 1 === step ? 'current' : ''} aria-current={i + 1 === step ? 'step' : undefined}>
          <span className="dot">{i + 1 < step ? <Icon name="check" /> : i + 1}</span>{label}
        </li>
      ))}
    </ol>
  );
}

export default function Register() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const saved = loadSaved();
  const [role, setRole] = useState(saved ? saved.role : 'TRAVELLER');
  const [step, setStep] = useState(saved ? 3 : 1);
  const [email, setEmail] = useState(saved ? saved.email : '');
  const [sent, setSent] = useState(null); // { expiresInSeconds, resendInSeconds }
  const [verified, setVerified] = useState(saved); // { email, registrationToken, expiresAt, role }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [form, setForm] = useState({ name: '', displayName: '', password: '', confirm: '' });
  const [phone, setPhone] = useState({ code: '+91', number: '' });
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState(null);
  const [errors, setErrors] = useState({});

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  if (user) return <Navigate to={homePathFor(user)} replace />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  function restart() {
    sessionStorage.removeItem(STORE);
    setVerified(null);
    setSent(null);
    setError(null);
    setStep(1);
  }

  // ---------- Step 1: email ----------
  async function sendCode(e) {
    e.preventDefault();
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) { setError('Enter a valid email address.'); return; }
    setBusy(true);
    setError(null);
    try {
      const res = await authApi.registerStart(value);
      setEmail(res.email);
      setSent(res);
      setStep(2);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // ---------- Step 2: verified ----------
  function onVerified(res) {
    const v = { email: res.email, registrationToken: res.registrationToken, expiresAt: Date.now() + (res.expiresInSeconds - 30) * 1000, role };
    sessionStorage.setItem(STORE, JSON.stringify(v));
    setVerified(v);
    toast.success('Email verified! Now complete your details.');
    setStep(3);
  }

  // ---------- Step 3: details ----------
  function pickPhoto(e) {
    const f = e.target.files[0] || null;
    e.target.value = '';
    if (!f) return;
    if (!PHOTO_TYPES.includes(f.type)) { toast.error('Choose a JPG, PNG or WebP image'); return; }
    if (f.size > PHOTO_MAX_MB * 1024 * 1024) { toast.error(`Maximum photo size is ${PHOTO_MAX_MB} MB`); return; }
    setPhoto(f);
    setPreview(URL.createObjectURL(f));
  }

  function validate() {
    const v = {};
    if (form.name.trim().length < 2) v.name = 'Enter your full name';
    if (form.displayName.trim().length > 60) v.displayName = 'At most 60 characters';
    const pe = phoneError(phone.code, phone.number, { required: role === 'MANAGER' });
    if (pe) v.phone = pe;
    if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) v.password = 'At least 8 characters with a letter and a number';
    if (form.password !== form.confirm) v.confirm = 'Passwords do not match';
    return v;
  }

  async function complete(e) {
    e.preventDefault();
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('registrationToken', verified.registrationToken);
      fd.append('role', role);
      fd.append('name', form.name.trim());
      if (form.displayName.trim()) fd.append('displayName', form.displayName.trim());
      if (phone.number) fd.append('phone', joinPhone(phone.code, phone.number));
      fd.append('password', form.password);
      fd.append('confirmPassword', form.confirm);
      if (photo) fd.append('photo', photo);
      const res = await authApi.registerComplete(fd);
      sessionStorage.removeItem(STORE);
      toast.success(role === 'MANAGER' ? 'Account created. Log in to submit your KYC documents.' : 'Account created. Welcome to StayWise!');
      navigate(`/login?as=${res.role}`, { replace: true, state: { email: res.email } });
    } catch (err) {
      const body = err.response && err.response.data;
      if (body && body.code === 'REGISTRATION_EXPIRED') {
        toast.error(body.message);
        restart();
        return;
      }
      if (body && Array.isArray(body.errors)) {
        setErrors(Object.fromEntries(body.errors.map((x) => [x.field === 'confirmPassword' ? 'confirm' : x.field, x.message])));
      }
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-split">
      <div className="auth-image">
        <img
          src="https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=1200&q=75"
          alt=""
          loading="eager"
        />
        <div className="auth-image-overlay">
          <Link to="/" className="brand"><Icon name="hotel" /> StayWise</Link>
          <h2>Start your journey with StayWise</h2>
          <p>Create an account for personalised recommendations, smart pricing and sustainable travel insights.</p>
        </div>
      </div>
      <div className="auth-form-side">
      <div className="card stack" style={{ maxWidth: 500 }}>
        <div className="auth-form-side-brand" style={{ display: 'none' }}>
          <Link to="/" className="brand"><Icon name="hotel" /> StayWise</Link>
        </div>
        <Steps step={step} />

        {step === 1 && (
          <form className="stack" onSubmit={sendCode} noValidate>
            <div>
              <h2 style={{ marginBottom: '0.35rem' }}>Create your account</h2>
              <p className="muted" style={{ margin: 0 }}>Start with your email address. We&apos;ll send you a 6-digit code to verify it.</p>
            </div>
            <div className="row" role="radiogroup" aria-label="Account type">
              {ROLES.map(([r, label, icon]) => (
                <button key={r} type="button" role="radio" aria-checked={role === r} className={`chip ${role === r ? 'on' : ''}`} style={{ padding: '0.5rem 0.9rem' }} onClick={() => setRole(r)}><Icon name={icon} /> {label}</button>
              ))}
            </div>
            {role === 'MANAGER' && <div className="notice">After registering, log in and submit your KYC documents. The manager dashboard unlocks once an administrator approves them — email verification alone does not approve a manager.</div>}
            {error && <div className="notice danger" role="alert">{error}</div>}
            <Field label="Email address">
              <input type="email" autoComplete="email" placeholder="you@gmail.com" value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} autoFocus />
            </Field>
            <button type="submit" className="btn" disabled={busy}>{busy ? <><span className="spinner sm" style={{ borderTopColor: '#fff' }} /> Sending code…</> : 'Send verification code'}</button>
            <small className="muted" style={{ textAlign: 'center' }}>Already have an account? <Link to="/login">Log in</Link></small>
          </form>
        )}

        {step === 2 && sent && (
          <OtpVerify
            email={email}
            expiresInSeconds={sent.expiresInSeconds}
            resendInSeconds={sent.resendInSeconds}
            verify={(code) => authApi.registerVerify(email, code)}
            resend={() => authApi.registerResend(email)}
            onVerified={onVerified}
            onBack={restart}
          />
        )}

        {step === 3 && verified && (
          <form className="stack" onSubmit={complete} noValidate>
            <div>
              <h2 style={{ marginBottom: '0.35rem' }}>{role === 'MANAGER' ? 'Your manager account' : 'Almost there'}</h2>
              <p className="muted" style={{ margin: 0 }}>Tell us a little about yourself to finish creating your {role === 'MANAGER' ? 'hotel manager' : 'traveller'} account.</p>
            </div>
            {error && <div className="notice danger" role="alert">{error}</div>}

            <div className="photo-picker">
              <Avatar src={preview} name={form.name || verified.email} size={72} />
              <div className="stack" style={{ gap: '0.35rem' }}>
                <b style={{ color: 'var(--navy)' }}>Profile photo <span className="muted" style={{ fontWeight: 400 }}>(optional)</span></b>
                <div className="row" style={{ gap: '0.5rem' }}>
                  <label className="btn secondary sm" style={{ cursor: 'pointer' }}>
                    {photo ? 'Change photo' : 'Upload photo'}
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={pickPhoto} hidden />
                  </label>
                  {photo && <button type="button" className="btn ghost sm" onClick={() => { setPhoto(null); setPreview(null); }}>Remove</button>}
                </div>
                <small className="muted">JPG, PNG or WebP · max {PHOTO_MAX_MB} MB</small>
              </div>
            </div>

            <div className="field">
              <label htmlFor="verified-email">Email address</label>
              <div className="verified-field">
                <input id="verified-email" value={verified.email} readOnly aria-readonly="true" />
                <span className="badge green"><Icon name="check" /> Verified</span>
              </div>
              <small className="help">Wrong address? <button type="button" className="link-btn" onClick={restart}>Start again with a different email</button></small>
            </div>

            <div className="form-grid">
              <Field label="Full name" error={errors.name}><input value={form.name} onChange={set('name')} autoComplete="name" autoFocus /></Field>
              <Field label="Display name (optional)" error={errors.displayName}><input value={form.displayName} onChange={set('displayName')} autoComplete="nickname" placeholder="What should we call you?" /></Field>
            </div>
            <div className="field">
              <label htmlFor="reg-phone">Phone number{role === 'MANAGER' ? '' : ' (optional)'}</label>
              <PhoneInput id="reg-phone" value={phone} onChange={setPhone} />
              {errors.phone && <span className="error">{errors.phone}</span>}
            </div>
            <div className="form-grid">
              <Field label="Password" error={errors.password} help={errors.password ? null : 'At least 8 characters, with a letter and a number'}><input type="password" value={form.password} onChange={set('password')} autoComplete="new-password" /></Field>
              <Field label="Confirm password" error={errors.confirm}><input type="password" value={form.confirm} onChange={set('confirm')} autoComplete="new-password" /></Field>
            </div>
            <button type="submit" className="btn" disabled={busy}>{busy ? <><span className="spinner sm" style={{ borderTopColor: '#fff' }} /> Creating account…</> : 'Create account'}</button>
          </form>
        )}
      </div>
      </div>
    </div>
  );
}
