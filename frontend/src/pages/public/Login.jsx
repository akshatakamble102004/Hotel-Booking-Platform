import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { homePathFor, useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../services/api';
import { Field } from '../../components/ui';

const PORTALS = [
  { role: 'TRAVELLER', label: '🧳 Traveller', hint: 'Book stays, plan trips and get recommendations.' },
  { role: 'MANAGER', label: '🏨 Manager', hint: 'Manage hotels, rooms, bookings, inventory and analytics (after KYC approval).' },
  { role: 'ADMIN', label: '🛡️ Admin', hint: 'Verify managers, monitor bookings and manage the platform. Admin accounts are created by the system administrator.' },
];

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const initialRole = PORTALS.some((p) => p.role === params.get('as')) ? params.get('as') : 'TRAVELLER';
  const [role, setRole] = useState(initialRole);
  const [form, setForm] = useState({ email: (location.state && location.state.email) || '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // Set when the account's email was never verified (accounts from before email-first registration).
  const [unverified, setUnverified] = useState(false);

  if (user) return <Navigate to={homePathFor(user)} replace />;
  const portal = PORTALS.find((p) => p.role === role);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const u = await login({ ...form, role });
      toast.success(`Welcome back, ${u.name.split(' ')[0]}!`);
      const from = location.state && location.state.from;
      navigate(from && from.startsWith(`/${u.role.toLowerCase()}`) ? from : homePathFor(u), { replace: true });
    } catch (err) {
      const body = err && err.response && err.response.data;
      setUnverified(Boolean(body && body.code === 'EMAIL_NOT_VERIFIED'));
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="full-center" style={{ padding: '1rem' }}>
      <form className="card stack" style={{ width: '100%', maxWidth: 440 }} onSubmit={submit}>
        <Link to="/" className="brand">🏨 StayWise</Link>
        <h2>Log in</h2>
        <div className="chips" role="radiogroup" aria-label="Login as">
          {PORTALS.map((p) => (
            <button key={p.role} type="button" role="radio" aria-checked={role === p.role}
              className={`chip ${role === p.role ? 'on' : ''}`} style={{ padding: '0.5rem 0.9rem' }}
              onClick={() => { setRole(p.role); setError(null); }}>
              {p.label}
            </button>
          ))}
        </div>
        <small>{portal.hint}</small>
        {error && (
          <div className="notice danger" role="alert">
            {error}
            {unverified && <> <Link to="/register">Verify your email and register →</Link></>}
          </div>
        )}
        <Field label="Email">
          <input type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label="Password">
          <input type="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        <button type="submit" className="btn" disabled={busy}>{busy ? 'Logging in…' : `Log in as ${portal.label.split(' ')[1]}`}</button>
        {role !== 'ADMIN'
          ? <small>No account? <Link to="/register">Register as a traveller or hotel manager</Link></small>
          : <small>Administrator accounts cannot be self-registered.</small>}
      </form>
    </div>
  );
}
