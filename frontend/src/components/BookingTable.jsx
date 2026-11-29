import { Fragment, useState } from 'react';
import useApi, { useDebounce } from '../hooks/useApi';
import { date, money } from '../utils/format';
import Spinner from './Spinner';
import { DemoBadge, EmptyState, ErrorState } from './States';
import { StatCard } from './ui';
import Icon from './Icon';

const STATUS_TONE = { CONFIRMED: 'teal', CANCELLED: 'red', COMPLETED: 'green' };

/**
 * Filterable, paginated booking table shared by manager booking management and admin monitoring.
 * `load(params)` fetches a page; `actions(booking, reload)` renders per-row buttons (optional);
 * `hotelFilter` renders a hotel <select> bound to (value, onChange).
 */
export default function BookingTable({ load, actions, hotelFilter, extraFilters = {} }) {
  const [filters, setFilters] = useState({ status: '', when: '', search: '', from: '', to: '', hotelId: '' });
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  const search = useDebounce(filters.search);
  const params = { ...extraFilters, status: filters.status || undefined, when: filters.when || undefined, search: search || undefined, from: filters.from || undefined, to: filters.to || undefined, hotelId: filters.hotelId || undefined, page, pageSize: 20 };
  const state = useApi(() => load(params), [filters.status, filters.when, search, filters.from, filters.to, filters.hotelId, page, JSON.stringify(extraFilters)]);
  const set = (k) => (e) => { setPage(1); setFilters({ ...filters, [k]: e.target ? e.target.value : e }); };
  const d = state.data;

  return (
    <div className="stack">
      {d && (
        <div className="grid grid-4">
          <StatCard label="Matching bookings" value={d.summary.total.toLocaleString()} />
          <StatCard label="Confirmed" value={d.summary.confirmed.toLocaleString()} tone="good" />
          <StatCard label="Cancelled" value={d.summary.cancelled.toLocaleString()} tone={d.summary.cancelled ? 'warn' : undefined} />
          <StatCard label="Revenue (not cancelled)" value={money(d.summary.revenue)} />
        </div>
      )}
      <div className="card row">
        <input style={{ flex: 2, minWidth: 200 }} placeholder="Search guest name, email or booking #" value={filters.search} onChange={set('search')} aria-label="Search bookings" />
        <select style={{ width: 'auto' }} value={filters.status} onChange={set('status')} aria-label="Status">
          <option value="">All statuses</option><option value="CONFIRMED">Confirmed</option><option value="COMPLETED">Completed</option><option value="CANCELLED">Cancelled</option>
        </select>
        <select style={{ width: 'auto' }} value={filters.when} onChange={set('when')} aria-label="Period">
          <option value="">Any time</option><option value="upcoming">Upcoming arrivals</option><option value="in_house">In house now</option><option value="past">Past stays</option>
        </select>
        <label className="row" style={{ gap: '0.3rem' }}><small>Check-in from</small><input type="date" style={{ width: 'auto' }} value={filters.from} onChange={set('from')} /></label>
        <label className="row" style={{ gap: '0.3rem' }}><small>to</small><input type="date" style={{ width: 'auto' }} value={filters.to} onChange={set('to')} /></label>
        {hotelFilter && hotelFilter(filters.hotelId, set('hotelId'))}
      </div>
      {state.loading && !d && <Spinner label="Loading bookings…" />}
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {d && (d.items.length === 0 ? <EmptyState icon={<Icon name="bookings" />} title="No bookings match these filters" /> : (
        <div className="card table-wrap" style={{ opacity: state.loading ? 0.6 : 1 }}>
          <table>
            <thead><tr><th>#</th><th>Guest</th><th>Hotel · room</th><th>Stay</th><th>Guests</th><th>Total</th><th>Channel</th><th>Status</th><th /></tr></thead>
            <tbody>
              {d.items.map((b) => (
                <Fragment key={b.id}>
                  <tr>
                    <td className="mono">{b.id}</td>
                    <td><b>{b.guest.name}</b><br /><small>{b.guest.email}</small></td>
                    <td>{b.hotel.name}<br /><small>{b.room.roomType}</small></td>
                    <td>{date(b.checkIn)} → {date(b.checkOut)}<br /><small>{b.nights} night{b.nights === 1 ? '' : 's'}</small></td>
                    <td>{b.guests}</td>
                    <td className="mono">{money(b.totalPrice)}</td>
                    <td><small>{b.channel}</small></td>
                    <td><span className={`badge ${STATUS_TONE[b.status]}`}>{b.status}</span> {b.isDemo && <DemoBadge />}</td>
                    <td className="row" style={{ gap: '0.3rem', flexWrap: 'nowrap' }}>
                      <button type="button" className="btn ghost sm" onClick={() => setOpen(open === b.id ? null : b.id)}>{open === b.id ? 'Hide' : 'Details'}</button>
                      {actions && actions(b, state.reload)}
                    </td>
                  </tr>
                  {open === b.id && (
                    <tr>
                      <td colSpan={9} style={{ background: 'var(--surface-2)' }}>
                        <dl className="kv">
                          <dt>Booked on</dt><dd>{date(b.createdAt)}</dd>
                          <dt>Average nightly price</dt><dd>{money(b.nightlyPrice)}</dd>
                          {b.cancelledAt && <><dt>Cancelled</dt><dd>{date(b.cancelledAt)}{b.cancelledBy ? ` by ${b.cancelledBy.name} (${b.cancelledBy.role.toLowerCase()})` : ''}</dd></>}
                          {b.cancellationReason && <><dt>Reason</dt><dd>{b.cancellationReason}</dd></>}
                          {b.completedAt && <><dt>Completed</dt><dd>{date(b.completedAt)}</dd></>}
                        </dl>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
          <div className="row" style={{ justifyContent: 'center', marginTop: '0.75rem' }}>
            <button type="button" className="btn secondary sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Previous</button>
            <span className="muted">Page {page} of {Math.max(1, Math.ceil(d.total / d.pageSize))}</span>
            <button type="button" className="btn secondary sm" disabled={page * d.pageSize >= d.total} onClick={() => setPage(page + 1)}>Next →</button>
          </div>
        </div>
      ))}
    </div>
  );
}
