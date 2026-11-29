import { useState } from 'react';
import toast from 'react-hot-toast';
import useApi, { useDebounce } from '../../hooks/useApi';
import { errorMessage, managerApi } from '../../services/api';
import { date } from '../../utils/format';
import Modal, { ConfirmDialog } from '../../components/Modal';
import Spinner from '../../components/Spinner';
import { EmptyState, ErrorState } from '../../components/States';
import { Field, PageHeader, StatCard } from '../../components/ui';
import { HotelFilter } from './Dashboard';
import Icon from '../../components/Icon';

const ALERT_LABEL = { LOW_STOCK: ['Low stock', 'amber'], EXPIRING_SOON: ['Expiring soon', 'amber'], EXPIRED: ['Expired', 'red'] };
const COPY = {
  HOTEL: { title: 'Hotel inventory', subtitle: 'Linen, amenities, housekeeping and maintenance stock.', icon: 'inventory' },
  RESTAURANT: { title: 'Restaurant inventory', subtitle: 'Food and beverage stock with expiry tracking.', icon: 'restaurant' },
};

function ItemForm({ scope, initial, onClose, onSaved }) {
  const hotels = useApi(() => managerApi.hotels.list(), []);
  const [form, setForm] = useState({ hotelId: '', name: '', category: '', quantity: 0, unit: 'pcs', reorderLevel: 0, expiryDate: '', ...initial });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save() {
    const v = {};
    if (!form.hotelId) v.hotelId = 'Choose a hotel';
    if (!form.name.trim()) v.name = 'Required';
    if (!(Number(form.quantity) >= 0)) v.quantity = 'Zero or more';
    if (!(Number(form.reorderLevel) >= 0)) v.reorderLevel = 'Zero or more';
    if (!form.unit.trim()) v.unit = 'Required';
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    try {
      const body = { hotelId: Number(form.hotelId), name: form.name, category: form.category || 'General', quantity: Number(form.quantity), unit: form.unit, reorderLevel: Number(form.reorderLevel), expiryDate: form.expiryDate || null };
      const api = managerApi.inventory(scope);
      if (initial.id) await api.update(initial.id, body); else await api.create(body);
      toast.success('Item saved');
      onSaved();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  }

  return (
    <Modal open title={initial.id ? `Edit ${initial.name}` : 'Add item'} onClose={onClose} footer={<><button type="button" className="btn secondary" onClick={onClose}>Cancel</button><button type="button" className="btn" onClick={save} disabled={busy}>Save</button></>}>
      <div className="form-grid">
        <Field label="Hotel" error={errors.hotelId}><select value={form.hotelId} onChange={set('hotelId')}><option value="">Choose…</option>{(hotels.data || []).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></Field>
        <Field label="Item name" error={errors.name}><input value={form.name} onChange={set('name')} /></Field>
        <Field label="Category"><input value={form.category} onChange={set('category')} /></Field>
        <Field label="Unit" error={errors.unit}><input value={form.unit} onChange={set('unit')} /></Field>
        <Field label="Quantity" error={errors.quantity}><input type="number" min="0" step="any" value={form.quantity} onChange={set('quantity')} /></Field>
        <Field label="Reorder level" error={errors.reorderLevel} help="Alert when quantity ≤ this"><input type="number" min="0" step="any" value={form.reorderLevel} onChange={set('reorderLevel')} /></Field>
        <Field label="Expiry date (optional)"><input type="date" value={form.expiryDate || ''} onChange={set('expiryDate')} /></Field>
      </div>
    </Modal>
  );
}

export default function Inventory({ scope }) {
  const copy = COPY[scope];
  const [filters, setFilters] = useState({ search: '', alert: '', hotelId: '' });
  const search = useDebounce(filters.search);
  const state = useApi(() => managerApi.inventory(scope).list({ search: search || undefined, alert: filters.alert || undefined, hotelId: filters.hotelId || undefined, pageSize: 200 }), [scope, search, filters.alert, filters.hotelId]);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [adjusting, setAdjusting] = useState(null);
  const [delta, setDelta] = useState('');

  async function remove() {
    try { await managerApi.inventory(scope).remove(deleting.id); toast.success('Item deleted'); state.reload(); } catch (err) { toast.error(errorMessage(err)); } finally { setDeleting(null); }
  }
  async function adjust(sign) {
    const n = Number(delta);
    if (!(n > 0)) { toast.error('Enter a positive amount'); return; }
    try { await managerApi.inventory(scope).adjust(adjusting.id, sign * n); toast.success('Quantity updated'); setAdjusting(null); setDelta(''); state.reload(); } catch (err) { toast.error(errorMessage(err)); }
  }

  const s = state.data && state.data.summary;
  return (
    <div className="stack">
      <PageHeader title={<><Icon name={copy.icon} /> {copy.title}</>} subtitle={copy.subtitle} actions={<button type="button" className="btn" onClick={() => setEditing({})}>+ Add item</button>} />
      {s && (
        <div className="grid grid-4">
          <StatCard label="Total items" value={s.totalItems} />
          <StatCard label="Low stock (reorder)" value={s.lowStock} tone={s.lowStock ? 'warn' : 'good'} />
          <StatCard label={`Expiring ≤ ${state.data.expiryAlertDays} days`} value={s.expiringSoon} tone={s.expiringSoon ? 'warn' : 'good'} />
          <StatCard label="Expired" value={s.expired} tone={s.expired ? 'danger' : 'good'} />
        </div>
      )}
      <div className="card row">
        <input style={{ flex: 2, minWidth: 200 }} placeholder="Search by name or category…" value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} aria-label="Search" />
        <select style={{ flex: 1, minWidth: 160 }} value={filters.alert} onChange={(e) => setFilters({ ...filters, alert: e.target.value })} aria-label="Alert filter">
          <option value="">All items</option><option value="LOW_STOCK">Low stock</option><option value="EXPIRING_SOON">Expiring soon</option><option value="EXPIRED">Expired</option>
        </select>
        <HotelFilter value={filters.hotelId} onChange={(hotelId) => setFilters({ ...filters, hotelId })} />
      </div>
      {state.loading && !state.data && <Spinner />}
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {state.data && (state.data.items.length === 0 ? <EmptyState icon={<Icon name={copy.icon} />} title="No items match" /> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Item</th><th>Hotel</th><th>Category</th><th>Quantity</th><th>Reorder level</th><th>Expiry</th><th>Alerts</th><th /></tr></thead>
            <tbody>
              {state.data.items.map((i) => (
                <tr key={i.id} className={i.alerts.includes('EXPIRED') ? 'danger-row' : i.alerts.length ? 'alert-row' : ''}>
                  <td><b>{i.name}</b></td><td><small>{i.hotel.name}</small></td><td>{i.category}</td>
                  <td className="mono">{i.quantity} {i.unit}</td><td className="mono">{i.reorderLevel} {i.unit}</td>
                  <td>{i.expiryDate ? date(i.expiryDate) : <small>—</small>}</td>
                  <td><div className="chips">{i.alerts.map((a) => <span key={a} className={`badge ${ALERT_LABEL[a][1]}`}><Icon name="warning" /> {ALERT_LABEL[a][0]}</span>)}</div></td>
                  <td className="row" style={{ gap: '0.3rem', flexWrap: 'nowrap' }}>
                    <button type="button" className="btn ghost sm" onClick={() => setAdjusting(i)}>± Stock</button>
                    <button type="button" className="btn secondary sm" onClick={() => setEditing(i)}>Edit</button>
                    <button type="button" className="btn danger sm" onClick={() => setDeleting(i)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      {editing && <ItemForm scope={scope} initial={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); state.reload(); }} />}
      <Modal open={Boolean(adjusting)} title={adjusting ? `Update stock: ${adjusting.name}` : ''} onClose={() => setAdjusting(null)} footer={(
        <><button type="button" className="btn secondary" onClick={() => adjust(-1)}>− Use / remove</button><button type="button" className="btn" onClick={() => adjust(1)}>+ Receive</button></>
      )}>
        {adjusting && <Field label={`Amount (${adjusting.unit})`} help={`Current: ${adjusting.quantity} ${adjusting.unit}`}><input type="number" min="0" step="any" value={delta} onChange={(e) => setDelta(e.target.value)} autoFocus /></Field>}
      </Modal>
      <ConfirmDialog open={Boolean(deleting)} title="Delete item?" message={deleting ? `${deleting.name} will be removed.` : ''} confirmLabel="Delete" onConfirm={remove} onCancel={() => setDeleting(null)} />
    </div>
  );
}
