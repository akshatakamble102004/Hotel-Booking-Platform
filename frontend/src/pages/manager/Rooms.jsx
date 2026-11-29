import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import useApi from '../../hooks/useApi';
import { errorMessage, managerApi } from '../../services/api';
import { roomTypeOptions, date, isoDay, money } from '../../utils/format';
import Modal, { ConfirmDialog } from '../../components/Modal';
import Spinner from '../../components/Spinner';
import { EmptyState, ErrorState } from '../../components/States';
import { Field, PageHeader } from '../../components/ui';
import { HotelFilter } from './Dashboard';
import Icon from '../../components/Icon';

function RoomForm({ initial, hotels, onClose, onSaved }) {
  const [form, setForm] = useState({ hotelId: initial.hotelId || (hotels[0] && hotels[0].id) || '', roomType: 'Standard Room', description: '', capacity: 2, basePrice: 3000, totalUnits: 5, amenities: [], ...initial });
  const [amenityText, setAmenityText] = useState((initial.amenities || []).join(', '));
  const [panorama, setPanorama] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save() {
    const v = {};
    if (!form.hotelId) v.hotelId = 'Choose a hotel';
    if (!form.roomType || form.roomType.trim().length < 2) v.roomType = 'Required';
    if (!(Number(form.capacity) >= 1 && Number(form.capacity) <= 20)) v.capacity = '1-20';
    if (!(Number(form.basePrice) > 0)) v.basePrice = 'Must be greater than 0';
    if (!(Number(form.totalUnits) >= 1)) v.totalUnits = 'At least 1';
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    try {
      const body = { roomType: form.roomType, description: form.description, capacity: Number(form.capacity), basePrice: Number(form.basePrice), totalUnits: Number(form.totalUnits), amenities: amenityText.split(',').map((s) => s.trim()).filter(Boolean) };
      const saved = initial.id ? await managerApi.rooms.update(initial.id, body) : await managerApi.rooms.create({ ...body, hotelId: Number(form.hotelId) });
      if (panorama) {
        const fd = new FormData();
        fd.append('panorama', panorama);
        await managerApi.uploadRoomPanorama(saved.id, fd);
      }
      toast.success(initial.id ? 'Room updated. Availability calendar adjusted.' : 'Room created with a 365-day availability calendar.');
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title={initial.id ? `Edit ${initial.roomType}` : 'Add a room type'} onClose={onClose} footer={(
      <><button type="button" className="btn secondary" onClick={onClose}>Cancel</button><button type="button" className="btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save room'}</button></>
    )}>
      <div className="form-grid">
        <Field label="Hotel" error={errors.hotelId}>
          <select value={form.hotelId} onChange={set('hotelId')} disabled={Boolean(initial.id)}>{hotels.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select>
        </Field>
        <Field label="Room type" error={errors.roomType}>
          <select value={form.roomType} onChange={set('roomType')}>{roomTypeOptions(form.roomType).map((r) => <option key={r} value={r}>{r}</option>)}</select>
        </Field>
        <Field label="Capacity (guests)" error={errors.capacity}><input type="number" min="1" max="20" value={form.capacity} onChange={set('capacity')} /></Field>
        <Field label="Total units" error={errors.totalUnits} help="Changes apply to every future night"><input type="number" min="1" max="1000" value={form.totalUnits} onChange={set('totalUnits')} /></Field>
        <Field label="Base price per night (₹)" error={errors.basePrice} className="full" help="Dynamic pricing applies 0.8x–1.4x to this. Existing bookings keep their price."><input type="number" min="1" value={form.basePrice} onChange={set('basePrice')} /></Field>
        <Field label="Amenities (comma separated)" className="full"><input value={amenityText} onChange={(e) => setAmenityText(e.target.value)} /></Field>
        <Field label="Description" className="full"><textarea value={form.description} onChange={set('description')} /></Field>
        <Field label="Room 360° panorama" className="full" help={form.panoramaUrl ? `Current: ${form.panoramaUrl}` : 'Optional equirectangular image'}><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPanorama(e.target.files[0] || null)} /></Field>
      </div>
    </Modal>
  );
}

function CalendarModal({ room, onClose }) {
  const [from, setFrom] = useState(isoDay(0));
  const cal = useApi(() => managerApi.roomCalendar(room.id, { from, days: 30 }), [room.id, from]);
  const [override, setOverride] = useState({ from: isoDay(0), to: isoDay(6), price: '' });
  const [busy, setBusy] = useState(false);

  async function apply(clear) {
    setBusy(true);
    try {
      const r = await managerApi.setCalendarPrice(room.id, { from: override.from, to: override.to, price: clear ? null : Number(override.price) });
      toast.success(clear ? 'Override cleared' : `Base price set for ${r.nightsUpdated} nights`);
      cal.reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <Modal open wide title={`${room.hotel.name} · ${room.roomType} · availability & price overrides`} onClose={onClose}>
      <div className="stack">
        <div className="card row">
          <Field label="Override from"><input type="date" value={override.from} onChange={(e) => setOverride({ ...override, from: e.target.value })} /></Field>
          <Field label="to"><input type="date" value={override.to} onChange={(e) => setOverride({ ...override, to: e.target.value })} /></Field>
          <Field label="Base price (₹)"><input type="number" min="1" value={override.price} onChange={(e) => setOverride({ ...override, price: e.target.value })} /></Field>
          <button type="button" className="btn" disabled={busy || !(Number(override.price) > 0)} onClick={() => apply(false)}>Set price</button>
          <button type="button" className="btn secondary" disabled={busy} onClick={() => apply(true)}>Clear override</button>
        </div>
        <div className="row"><Field label="Show 30 days from"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field></div>
        {cal.loading && !cal.data ? <Spinner /> : cal.error ? <ErrorState message={cal.error} /> : cal.data && (
          <div className="grid grid-auto" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: '0.5rem' }}>
            {cal.data.nights.map((n) => {
              const sold = room.totalUnits - n.units_available;
              return (
                <div key={n.date} className="card" style={{ padding: '0.5rem', background: n.units_available === 0 ? 'var(--red-50)' : sold / room.totalUnits > 0.7 ? 'var(--amber-50)' : undefined }}>
                  <b style={{ fontSize: '0.85rem' }}>{date(n.date)}</b>
                  <div style={{ fontSize: '0.8rem' }}>{n.units_available}/{room.totalUnits} free</div>
                  <div style={{ fontSize: '0.8rem' }} className="mono">{money(n.price || room.basePrice)}{n.price && <span className="badge amber" style={{ marginLeft: 4 }}>override</span>}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}

export default function ManagerRooms() {
  const [params, setParams] = useSearchParams();
  const hotelId = params.get('hotelId') || '';
  const hotels = useApi(() => managerApi.hotels.list(), []);
  const state = useApi(() => managerApi.rooms.list({ hotelId: hotelId || undefined }), [hotelId]);
  const [editing, setEditing] = useState(null);
  const [calendar, setCalendar] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      await managerApi.rooms.remove(deleting.id);
      toast.success('Room deleted');
      state.reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); setDeleting(null); }
  }

  return (
    <div className="stack">
      <PageHeader title="Rooms & pricing" subtitle="Room types, base prices, units and nightly availability." actions={(
        <>
          <HotelFilter value={hotelId} onChange={(v) => setParams(v ? { hotelId: v } : {})} />
          <button type="button" className="btn" disabled={!hotels.data || hotels.data.length === 0} onClick={() => setEditing({ hotelId: hotelId ? Number(hotelId) : undefined })}>+ Add room</button>
        </>
      )} />
      {state.loading && !state.data && <Spinner />}
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {state.data && (state.data.length === 0 ? <EmptyState icon={<Icon name="room" />} title="No rooms yet">Add a room type to start taking bookings.</EmptyState> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Hotel</th><th>Room type</th><th>Capacity</th><th>Units</th><th>Base price</th><th>Amenities</th><th /></tr></thead>
            <tbody>
              {state.data.map((r) => (
                <tr key={r.id}>
                  <td>{r.hotel.name}</td><td><b>{r.roomType}</b></td><td>{r.capacity}</td><td className="mono">{r.totalUnits}</td>
                  <td className="mono">{money(r.basePrice)}</td><td><small>{r.amenities.join(', ')}</small></td>
                  <td className="row" style={{ gap: '0.35rem', flexWrap: 'nowrap' }}>
                    <button type="button" className="btn ghost sm" onClick={() => setCalendar(r)}>Calendar</button>
                    <button type="button" className="btn secondary sm" onClick={() => setEditing(r)}>Edit</button>
                    <button type="button" className="btn danger sm" onClick={() => setDeleting(r)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {editing && hotels.data && <RoomForm initial={editing} hotels={hotels.data} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); state.reload(); }} />}
      {calendar && <CalendarModal room={calendar} onClose={() => setCalendar(null)} />}
      <ConfirmDialog open={Boolean(deleting)} title="Delete room type?" busy={busy} confirmLabel="Delete" onConfirm={remove} onCancel={() => setDeleting(null)}
        message={deleting ? `${deleting.roomType} at ${deleting.hotel.name}. Rooms with booking history cannot be deleted.` : ''} />
    </div>
  );
}
