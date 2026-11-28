import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { homePathFor, useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../services/api';
import { Field } from '../../components/ui';

function validate(f) {
  const e = {};
  if (f.name.trim().length < 2) e.name = 'Enter your full name';
  if (!/^\S+@\S+\.\S+$/.test(f.email)) e.email = 'Enter a valid email';
  if (f.password.length < 8 || !/[A-Za-z]/.test(f.password) || !/\d/.test(f.password)) e.password = 'At least 8 characters with a letter and a number';
  if (f.password !== f.confirm) e.confirm = 'Passwords do not match';
  return e;
}

export default function Register() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '', role: 'TRAVELLER', phone: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={homePathFor(user)} replace />;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    const v = validate(form);
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    try {
      const { confirm, ...body } = form;
      const u = await register(body);
      toast.success(u.role === 'MANAGER' ? 'Account created. Please complete KYC verification.' : 'Welcome to StayWise!');
      navigate(homePathFor(u), { replace: true });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="full-center" style={{ padding: '1rem' }}>
      <form className="card stack" style={{ width: '100%', maxWidth: 480 }} onSubmit={submit} noValidate>
        <Link to="/" className="brand">🏨 StayWise</Link>
        <h2>Create your account</h2>
        <div className="row">
          {[['TRAVELLER', '🧳 I am travelling'], ['MANAGER', '🏨 I manage a hotel']].map(([role, label]) => (
            <label key={role} className={`chip ${form.role === role ? 'on' : ''}`} style={{ padding: '0.5rem 0.9rem' }}>
              <input type="radio" name="role" value={role} checked={form.role === role} onChange={set('role')} style={{ display: 'none' }} />{label}
            </label>
          ))}
        </div>
        {form.role === 'MANAGER' && <div className="notice">Manager accounts start as <b>pending</b>. Upload your ID and property documents, then an administrator approves your account.</div>}
        <Field label="Full name" error={errors.name}><input value={form.name} onChange={set('name')} autoComplete="name" /></Field>
        <Field label="Email" error={errors.email}><input type="email" value={form.email} onChange={set('email')} autoComplete="email" /></Field>
        <Field label="Phone (optional)"><input value={form.phone} onChange={set('phone')} autoComplete="tel" /></Field>
        <div className="form-grid">
          <Field label="Password" error={errors.password}><input type="password" value={form.password} onChange={set('password')} autoComplete="new-password" /></Field>
          <Field label="Confirm password" error={errors.confirm}><input type="password" value={form.confirm} onChange={set('confirm')} autoComplete="new-password" /></Field>
        </div>
        <button type="submit" className="btn" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
        <small>Already registered? <Link to="/login">Log in</Link></small>
      </form>
    </div>
  );
}
