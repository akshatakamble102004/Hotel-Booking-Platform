import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import useApi from '../../hooks/useApi';
import { errorMessage, managerApi } from '../../services/api';
import { FACILITIES, GREEN_FEATURES } from '../../utils/format';
import Modal, { ConfirmDialog } from '../../components/Modal';
import Spinner from '../../components/Spinner';
import { EmptyState, ErrorState } from '../../components/States';
import { ChipSelect, Field, PageHeader } from '../../components/ui';
import Icon from '../../components/Icon';
import LocationPicker from '../../components/LocationPicker';

const EMPTY = { name: '', description: '', address: '', city: 'Bangkok', neighbourhood: '', latitude: '', longitude: '', starRating: 3, amenities: [], greenInformation: {}, imageUrl: '', panoramaUrl: '', checkInTime: '14:00', checkOutTime: '12:00', freeCancellationHours: 48 };

function validate(f) {
  const e = {};
  if (f.name.trim().length < 2) e.name = 'Required';
  if (f.address.trim().length < 3) e.address = 'Required';
  if (f.neighbourhood.trim().length < 2) e.neighbourhood = 'Required';
  if (f.latitude === '' || f.longitude === '') e.location = 'Click the map to place the hotel';
  return e;
}

function HotelForm({ initial, onSaved, onClose }) {
  const [form, setForm] = useState({ ...EMPTY, ...initial });
  const [errors, setErrors] = useState({});
  const [panorama, setPanorama] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save() {
    const v = validate(form);
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    try {
      const body = {
        name: form.name, description: form.description, address: form.address, city: form.city, neighbourhood: form.neighbourhood,
        latitude: Number(form.latitude), longitude: Number(form.longitude), starRating: Number(form.starRating) || null,
        amenities: form.amenities, greenInformation: form.greenInformation, imageUrl: form.imageUrl || null, panoramaUrl: form.panoramaUrl || null,
        checkInTime: form.checkInTime, checkOutTime: form.checkOutTime, freeCancellationHours: Number(form.freeCancellationHours),
      };
      const saved = initial.id ? await managerApi.hotels.update(initial.id, body) : await managerApi.hotels.create(body);
      if (panorama) {
        const fd = new FormData();
        fd.append('panorama', panorama);
        await managerApi.uploadHotelPanorama(saved.id, fd);
      }
      toast.success(initial.id ? 'Hotel updated. Green score is being recalculated.' : 'Hotel created. Add rooms next.');
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open wide title={initial.id ? `Edit ${initial.name}` : 'Add a hotel'} onClose={onClose} footer={(
      <><button type="button" className="btn secondary" onClick={onClose}>Cancel</button><button type="button" className="btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save hotel'}</button></>
    )}>
      <div className="form-grid">
        <Field label="Hotel name" error={errors.name}><input value={form.name} onChange={set('name')} /></Field>
        <Field label="Star rating"><select value={form.starRating || ''} onChange={set('starRating')}>{[1, 2, 3, 4, 5].map((s) => <option key={s} value={s}>{s} ★</option>)}</select></Field>
        <Field label="Description" className="full"><textarea value={form.description} onChange={set('description')} /></Field>
        <Field label="Address" className="full" error={errors.address}><input value={form.address} onChange={set('address')} /></Field>
        <Field label="Neighbourhood" error={errors.neighbourhood}><input value={form.neighbourhood} onChange={set('neighbourhood')} /></Field>
        <Field label="City"><input value={form.city} onChange={set('city')} /></Field>
        <Field label="Location on map" className="full" error={errors.location}>
          <LocationPicker latitude={form.latitude} longitude={form.longitude} error={errors.location}
            onChange={(lat, lng) => { setForm({ ...form, latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) }); setErrors({ ...errors, location: undefined }); }} />
        </Field>
        <Field label="Check-in time"><input type="time" value={form.checkInTime} onChange={set('checkInTime')} /></Field>
        <Field label="Check-out time"><input type="time" value={form.checkOutTime} onChange={set('checkOutTime')} /></Field>
        <Field label="Free cancellation (hours before check-in)"><input type="number" min="0" max="720" value={form.freeCancellationHours} onChange={set('freeCancellationHours')} /></Field>
        <Field label="Cover image URL (optional)"><input value={form.imageUrl || ''} onChange={set('imageUrl')} /></Field>
        <Field label="Amenities" className="full"><ChipSelect options={[...new Set([...FACILITIES, ...form.amenities])]} value={form.amenities} onChange={(amenities) => setForm({ ...form, amenities })} /></Field>
        <Field label="Sustainability features (used by the Green Score)" className="full">
          <ChipSelect options={Object.keys(GREEN_FEATURES)} labels={GREEN_FEATURES} value={Object.keys(form.greenInformation).filter((k) => form.greenInformation[k])}
            onChange={(keys) => setForm({ ...form, greenInformation: Object.fromEntries(Object.keys(GREEN_FEATURES).map((k) => [k, keys.includes(k)])) })} />
        </Field>
        <Field label="Lobby 360° panorama (equirectangular JPG/PNG/WebP)" className="full" help={form.panoramaUrl ? `Current: ${form.panoramaUrl}` : 'Optional'}>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPanorama(e.target.files[0] || null)} />
        </Field>
      </div>
    </Modal>
  );
}

export default function ManagerHotels() {
  const state = useApi(() => managerApi.hotels.list(), []);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      await managerApi.hotels.remove(deleting.id);
      toast.success('Hotel deleted');
      setDeleting(null);
      state.reload();
    } catch (err) {
      toast.error(errorMessage(err));
      setDeleting(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <PageHeader title="My hotels" subtitle="Create and edit properties. Facilities and location feed the Green Score." actions={<button type="button" className="btn" onClick={() => setEditing({})}>+ Add hotel</button>} />
      {state.loading && !state.data && <Spinner />}
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {state.data && (state.data.length === 0 ? <EmptyState icon={<Icon name="hotel" />} title="No hotels yet"><button type="button" className="btn" onClick={() => setEditing({})}>Add your first hotel</button></EmptyState> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Hotel</th><th>Neighbourhood</th><th>Room types</th><th>Units</th><th>Green score</th><th /></tr></thead>
            <tbody>
              {state.data.map((h) => (
                <tr key={h.id}>
                  <td><b>{h.name}</b> {h.isDemo && <span className="badge demo">DEMO</span>}<br /><small>{'★'.repeat(h.starRating || 0)} {h.address}</small></td>
                  <td>{h.neighbourhood}</td>
                  <td>{h.rooms.map((r) => r.roomType).join(', ') || <small>none</small>}</td>
                  <td className="mono">{h.rooms.reduce((s, r) => s + r.totalUnits, 0)}</td>
                  <td>{h.greenScore ? <span className="badge green"><Icon name="leaf" /> {Math.round(h.greenScore.score)}</span> : <small>pending</small>}</td>
                  <td className="row" style={{ gap: '0.35rem', flexWrap: 'nowrap' }}>
                    <Link className="btn ghost sm" to={`/manager/rooms?hotelId=${h.id}`}>Rooms</Link>
                    <button type="button" className="btn secondary sm" onClick={() => setEditing(h)}>Edit</button>
                    <button type="button" className="btn danger sm" onClick={() => setDeleting(h)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {editing && <HotelForm initial={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); state.reload(); }} />}
      <ConfirmDialog open={Boolean(deleting)} title="Delete hotel?" busy={busy} confirmLabel="Delete"
        message={deleting ? `${deleting.name} and its rooms and inventory will be removed. Hotels with booking history cannot be deleted.` : ''}
        onConfirm={remove} onCancel={() => setDeleting(null)} />
    </div>
  );
}
