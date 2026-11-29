import { useState } from 'react';
import toast from 'react-hot-toast';
import useApi, { useDebounce } from '../../hooks/useApi';
import { adminApi, errorMessage } from '../../services/api';
import { date } from '../../utils/format';
import Modal from '../../components/Modal';
import Spinner from '../../components/Spinner';
import { DemoBadge, EmptyState, ErrorState } from '../../components/States';
import { Field, PageHeader } from '../../components/ui';
import Icon from '../../components/Icon';

/** All hotel listings on the platform. Hiding a listing removes it from travellers without deleting data. */
export default function AdminHotels() {
  const [filters, setFilters] = useState({ search: '', status: '' });
  const [page, setPage] = useState(1);
  const search = useDebounce(filters.search);
  const state = useApi(() => adminApi.hotels({ search: search || undefined, status: filters.status || undefined, page, pageSize: 25 }), [search, filters.status, page]);
  const [target, setTarget] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const d = state.data;

  async function apply() {
    setBusy(true);
    try {
      await adminApi.setHotelStatus(target.id, !target.isActive, reason.trim() || null);
      toast.success(target.isActive ? `${target.name} hidden from travellers` : `${target.name} is listed again`);
      setTarget(null);
      setReason('');
      state.reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <PageHeader title="Hotels & listings" subtitle="All properties on the platform with their manager, size, bookings and ratings." />
      <div className="card row">
        <input style={{ flex: 2, minWidth: 200 }} placeholder="Search hotel, area, city or manager" value={filters.search} onChange={(e) => { setPage(1); setFilters({ ...filters, search: e.target.value }); }} aria-label="Search hotels" />
        <select style={{ width: 'auto' }} value={filters.status} onChange={(e) => { setPage(1); setFilters({ ...filters, status: e.target.value }); }} aria-label="Listing status">
          <option value="">All listings</option><option value="ACTIVE">Listed</option><option value="HIDDEN">Hidden</option>
        </select>
      </div>
      {state.loading && !d && <Spinner />}
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {d && (d.items.length === 0 ? <EmptyState icon={<Icon name="hotel" />} title="No hotels match" /> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Hotel</th><th>Manager</th><th>Rooms</th><th>Bookings</th><th>Rating</th><th>Green</th><th>Added</th><th>Listing</th><th /></tr></thead>
            <tbody>{d.items.map((h) => (
              <tr key={h.id} className={h.isActive ? '' : 'danger-row'}>
                <td><b>{h.name}</b> {h.isDemo && <DemoBadge />}<br /><small>{h.neighbourhood}{h.city ? `, ${h.city}` : ''} · {'★'.repeat(h.starRating || 0)}</small></td>
                <td>{h.managerName}<br /><small>{h.managerEmail}</small></td>
                <td className="mono">{h.roomTypes} types · {h.units} units</td>
                <td className="mono">{h.bookings.toLocaleString()}</td>
                <td className="mono">{h.avgRating ?? '—'}</td>
                <td>{h.greenScore != null ? <span className="badge green">{Math.round(h.greenScore)}</span> : '—'}</td>
                <td>{date(h.createdAt)}</td>
                <td><span className={`badge ${h.isActive ? 'green' : 'red'}`}>{h.isActive ? 'Listed' : 'Hidden'}</span></td>
                <td><button type="button" className={`btn sm ${h.isActive ? 'danger' : 'success'}`} onClick={() => setTarget(h)}>{h.isActive ? 'Hide' : 'Restore'}</button></td>
              </tr>
            ))}</tbody>
          </table>
          <div className="row" style={{ justifyContent: 'center', marginTop: '0.75rem' }}>
            <button type="button" className="btn secondary sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Previous</button>
            <span className="muted">Page {page} of {Math.max(1, Math.ceil(d.total / d.pageSize))}</span>
            <button type="button" className="btn secondary sm" disabled={page * d.pageSize >= d.total} onClick={() => setPage(page + 1)}>Next →</button>
          </div>
        </div>
      ))}
      <Modal open={Boolean(target)} title={target ? `${target.isActive ? 'Hide' : 'Restore'} ${target.name}?` : ''} onClose={() => setTarget(null)} footer={(
        <>
          <button type="button" className="btn secondary" onClick={() => setTarget(null)} disabled={busy}>Cancel</button>
          <button type="button" className={`btn ${target && target.isActive ? 'danger' : 'success'}`} onClick={apply} disabled={busy}>{target && target.isActive ? 'Hide listing' : 'Restore listing'}</button>
        </>
      )}>
        {target && (
          <div className="stack">
            <p>{target.isActive
              ? 'Travellers will no longer find, view, quote or book this hotel. Existing bookings, rooms and history are kept and its manager can still edit it.'
              : 'The hotel becomes visible and bookable for travellers again.'}</p>
            <Field label="Note for the activity log (optional)"><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
