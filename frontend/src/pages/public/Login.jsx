import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { homePathFor, useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../services/api';
import { Field } from '../../components/ui';
import Icon from '../../components/Icon';

const PORTALS = [
  { role: 'TRAVELLER', icon: 'luggage', label: 'Traveller', hint: 'Book stays, plan trips and get recommendations.' },
  { role: 'MANAGER', icon: 'hotel', label: 'Manager', hint: 'Manage hotels, rooms, bookings, inventory and analytics (after KYC approval).' },
  { role: 'ADMIN', icon: 'admin', label: 'Admin', hint: 'Admin accounts are created by the system administrator.' },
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
    <div className="auth-split">
      <div className="auth-image">
        <img
          src="https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?w=1200&q=75"
          alt=""
          loading="eager"
        />
        <div className="auth-image-overlay">
          <Link to="/" className="brand"><Icon name="hotel" /> StayWise</Link>
          <h2>Welcome back to StayWise</h2>
          <p>Smart recommendations, transparent pricing and sustainable travel — all in one platform.</p>
        </div>
      </div>

      <div className="auth-form-side">
        <form className="card stack" onSubmit={submit}>
          <div className="auth-form-side-brand" style={{ display: 'none' }}>
            <Link to="/" className="brand"><Icon name="hotel" /> StayWise</Link>
          </div>
          <div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: '1.6rem', marginBottom: '0.3rem' }}>Log in to your account</h2>
            <p className="muted" style={{ margin: 0, fontSize: '0.9rem' }}>Choose your portal and sign in to continue.</p>
          </div>
          <div className="chips" role="radiogroup" aria-label="Login as">
            {PORTALS.map((p) => (
              <button key={p.role} type="button" role="radio" aria-checked={role === p.role}
                className={`chip ${role === p.role ? 'on' : ''}`} style={{ padding: '0.5rem 0.9rem' }}
                onClick={() => { setRole(p.role); setError(null); }}>
                <Icon name={p.icon} /> {p.label}
              </button>
            ))}
          </div>
          <small className="muted">{portal.hint}</small>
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
          <button type="submit" className="btn" disabled={busy} style={{ marginTop: '0.25rem' }}>{busy ? 'Logging in…' : `Log in as ${portal.label}`}</button>
          {role !== 'ADMIN'
            ? <small style={{ textAlign: 'center' }}>No account? <Link to="/register">Register as a traveller or hotel manager</Link></small>
            : <small style={{ textAlign: 'center' }}>Administrator accounts cannot be self-registered.</small>}
        </form>
      </div>
    </div>
  );
}
