import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import useApi from '../../hooks/useApi';
import { errorMessage, travellerApi } from '../../services/api';
import { ASPECTS, FACILITIES, INTERESTS, ROOM_TYPES } from '../../utils/format';
import { ChipSelect, Field } from '../../components/ui';
import Spinner from '../../components/Spinner';
import { ErrorState } from '../../components/States';
import Icon from '../../components/Icon';

const EMPTY = { budgetMin: '', budgetMax: '', preferredArea: '', roomType: '', facilities: [], interests: [], aspectWeights: {}, travellers: 2, tripDuration: 3 };

export default function Profile() {
  const { user } = useAuth();
  const state = useApi(() => travellerApi.getPreferences(), []);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (state.data) setForm({ ...EMPTY, ...Object.fromEntries(Object.entries(state.data).filter(([, v]) => v !== null)) });
  }, [state.data]);

  if (state.loading && !state.data) return <Spinner />;
  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />;

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const weight = (a) => (form.aspectWeights[a] ?? 3);

  async function save(e) {
    e.preventDefault();
    const v = {};
    const min = form.budgetMin === '' ? null : Number(form.budgetMin);
    const max = form.budgetMax === '' ? null : Number(form.budgetMax);
    if (min !== null && min < 0) v.budgetMin = 'Must be positive';
    if (max !== null && min !== null && min > max) v.budgetMax = 'Must be at least the minimum';
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    try {
      await travellerApi.savePreferences({
        ...form,
        budgetMin: min,
        budgetMax: max,
        travellers: Number(form.travellers) || null,
        tripDuration: Number(form.tripDuration) || null,
        aspectWeights: Object.fromEntries(ASPECTS.map((a) => [a, Number(weight(a))])),
      });
      toast.success('Preferences saved. Your recommendations are updated.');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={save}>
      <div className="page-hero">
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <div>
            <p className="section-label" style={{ color: 'var(--gold-300)' }}>Settings</p>
            <h1>Travel preferences</h1>
            <p>Used by the hybrid recommender and the trip planner.</p>
          </div>
          <button type="submit" className="btn accent" disabled={busy}>{busy ? 'Saving…' : 'Save preferences'}</button>
        </div>
      </div>
      <div className="card">
        <h3><Icon name="user" /> Account</h3>
        <dl className="kv"><dt>Name</dt><dd>{user.name}</dd><dt>Email</dt><dd>{user.email}</dd><dt>Member since</dt><dd>{new Date(user.createdAt).toLocaleDateString()}</dd></dl>
      </div>
      <div className="grid grid-2">
        <div className="card form-grid">
          <h3 className="full"><Icon name="budget" /> Budget & stay</h3>
          <Field label="Min budget / night (₹)" error={errors.budgetMin}><input type="number" min="0" value={form.budgetMin} onChange={set('budgetMin')} /></Field>
          <Field label="Max budget / night (₹)" error={errors.budgetMax}><input type="number" min="0" value={form.budgetMax} onChange={set('budgetMax')} /></Field>
          <Field label="Preferred area"><input value={form.preferredArea} onChange={set('preferredArea')} placeholder="e.g. Watthana, Bang Rak" /></Field>
          <Field label="Room type">
            <select value={form.roomType} onChange={set('roomType')}><option value="">Any</option>{ROOM_TYPES.map((r) => <option key={r}>{r}</option>)}</select>
          </Field>
          <Field label="Number of travellers"><input type="number" min="1" max="20" value={form.travellers} onChange={set('travellers')} /></Field>
          <Field label="Preferred trip duration (days)"><input type="number" min="1" max="60" value={form.tripDuration} onChange={set('tripDuration')} /></Field>
        </div>
        <div className="card">
          <h3><Icon name="star" /> What matters most to you?</h3>
          <small>Importance of each review aspect (0 = ignore, 5 = essential).</small>
          <div className="stack" style={{ gap: '0.6rem', marginTop: '0.75rem' }}>
            {ASPECTS.map((a) => (
              <div key={a} className="row between" style={{ gap: '0.5rem' }}>
                <span style={{ minWidth: 150 }}>{a}</span>
                <input type="range" min="0" max="5" step="1" value={weight(a)} style={{ flex: 1 }} aria-label={a}
                  onChange={(e) => setForm({ ...form, aspectWeights: { ...form.aspectWeights, [a]: Number(e.target.value) } })} />
                <b className="mono" style={{ width: 16 }}>{weight(a)}</b>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="card"><h3><Icon name="waves" /> Facilities</h3><ChipSelect options={FACILITIES} value={form.facilities} onChange={(facilities) => setForm({ ...form, facilities })} /></div>
      <div className="card"><h3><Icon name="target" /> Travel interests</h3><ChipSelect options={INTERESTS} value={form.interests} onChange={(interests) => setForm({ ...form, interests })} /></div>
    </form>
  );
}
