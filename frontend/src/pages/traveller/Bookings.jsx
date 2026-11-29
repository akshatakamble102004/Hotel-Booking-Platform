import { Fragment, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import useApi from '../../hooks/useApi';
import { bookingApi, errorMessage } from '../../services/api';
import { date, money } from '../../utils/format';
import { ConfirmDialog } from '../../components/Modal';
import Spinner from '../../components/Spinner';
import { EmptyState, ErrorState } from '../../components/States';
import Icon from '../../components/Icon';

const STATUS_TONE = { CONFIRMED: 'teal', CANCELLED: 'red', COMPLETED: '' };

export default function Bookings() {
  const location = useLocation();
  const highlight = location.state && location.state.highlight;
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState(highlight || null);
  const [cancelling, setCancelling] = useState(null);
  const [busy, setBusy] = useState(false);
  const state = useApi(() => bookingApi.list({ status: status || undefined, page, pageSize: 10 }), [status, page]);

  async function doCancel() {
    setBusy(true);
    try {
      await bookingApi.cancel(cancelling.id);
      toast.success('Booking cancelled. The room has been released.');
      setCancelling(null);
      state.reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <div className="page-hero">
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <div>
            <p className="section-label" style={{ color: 'var(--gold-300)' }}>Manage</p>
            <h1>My bookings</h1>
          </div>
          <select value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }} aria-label="Status filter" style={{ width: 'auto', background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)', borderRadius: 10 }}>
            <option value="">All statuses</option><option value="CONFIRMED">Confirmed</option><option value="COMPLETED">Completed</option><option value="CANCELLED">Cancelled</option>
          </select>
        </div>
      </div>
      {state.loading && !state.data && <Spinner />}
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {state.data && (state.data.items.length === 0 ? <EmptyState icon={<Icon name="luggage" />} title="No bookings found"><Link to="/traveller/hotels">Find a hotel</Link></EmptyState> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>#</th><th>Hotel</th><th>Room</th><th>Dates</th><th>Guests</th><th>Total</th><th>Status</th><th /></tr></thead>
            <tbody>
              {state.data.items.map((b) => (
                <Fragment key={b.id}>
                  <tr style={highlight === b.id ? { background: 'var(--green-50)' } : undefined}>
                    <td className="mono">{b.id}</td>
                    <td><Link to={`/traveller/hotels/${b.room.hotel.id}`}>{b.room.hotel.name}</Link></td>
                    <td>{b.room.roomType}</td>
                    <td>{date(b.checkIn)} → {date(b.checkOut)}</td>
                    <td>{b.guests}</td>
                    <td className="mono">{money(b.totalPrice)}</td>
                    <td><span className={`badge ${STATUS_TONE[b.status]}`}>{b.status}</span></td>
                    <td className="row" style={{ gap: '0.35rem', flexWrap: 'nowrap' }}>
                      <button type="button" className="btn ghost sm" onClick={() => setExpanded(expanded === b.id ? null : b.id)}>{expanded === b.id ? 'Hide' : 'Details'}</button>
                      {b.canCancel && <button type="button" className="btn danger sm" onClick={() => setCancelling(b)}>Cancel</button>}
                    </td>
                  </tr>
                  {expanded === b.id && (
                    <tr>
                      <td colSpan={8} style={{ background: 'var(--surface-2)' }}>
                        <div className="row" style={{ alignItems: 'flex-start', gap: '2rem' }}>
                          <div>
                            <b>Prices locked at booking time</b>
                            {b.nights.length ? (
                              <ul style={{ margin: '0.25rem 0', paddingLeft: '1rem' }}>
                                {b.nights.map((n) => <li key={n.date}>{date(n.date)}: {money(n.price)} ({n.multiplier}x)</li>)}
                              </ul>
                            ) : <p className="muted">Average {money(b.nightlyPrice)}/night</p>}
                          </div>
                          <div>
                            <b>Policy</b>
                            <p className="muted" style={{ margin: '0.25rem 0' }}>Check-in from {b.room.hotel.checkInTime}, check-out by {b.room.hotel.checkOutTime}.<br />Free cancellation until {b.room.hotel.freeCancellationHours}h before check-in.</p>
                            <small>Booked {date(b.createdAt)} via {b.channel}{b.cancelledAt ? ` · cancelled ${date(b.cancelledAt)}` : ''}</small>
                            {b.cancellationReason && <div className="notice warn" style={{ marginTop: 6 }}>Cancellation reason: {b.cancellationReason}</div>}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
          <div className="row" style={{ justifyContent: 'center', marginTop: '0.75rem' }}>
            <button type="button" className="btn secondary sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Previous</button>
            <span className="muted">Page {page} of {Math.max(1, Math.ceil(state.data.total / state.data.pageSize))}</span>
            <button type="button" className="btn secondary sm" disabled={page * state.data.pageSize >= state.data.total} onClick={() => setPage(page + 1)}>Next →</button>
          </div>
        </div>
      ))}
      <ConfirmDialog
        open={Boolean(cancelling)}
        title="Cancel this booking?"
        message={cancelling ? `${cancelling.room.hotel.name}, ${date(cancelling.checkIn)} → ${date(cancelling.checkOut)}. The room will be released for other guests.` : ''}
        confirmLabel="Cancel booking"
        busy={busy}
        onConfirm={doCancel}
        onCancel={() => setCancelling(null)}
      />
    </div>
  );
}
