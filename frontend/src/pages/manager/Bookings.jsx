import { useState } from 'react';
import toast from 'react-hot-toast';
import { errorMessage, managerApi } from '../../services/api';
import { date, isoDay } from '../../utils/format';
import BookingTable from '../../components/BookingTable';
import Modal from '../../components/Modal';
import { Field, PageHeader } from '../../components/ui';
import { HotelFilter } from './Dashboard';

/** Reservations at the manager's own hotels: search, filter, cancel (with reason) and complete stays. */
export default function ManagerBookings() {
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  async function act(booking, action, reload, body = {}) {
    setBusy(true);
    try {
      await managerApi.updateBooking(booking.id, { action, ...body });
      toast.success(action === 'cancel' ? `Booking #${booking.id} cancelled; the room-nights are available again.` : `Booking #${booking.id} marked as completed.`);
      setCancelling(null);
      setReason('');
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <PageHeader title="Booking management" subtitle="Reservations at your hotels, stored in PostgreSQL. Cancelling releases the room-nights back to inventory." />
      <BookingTable
        load={(params) => managerApi.bookings(params)}
        hotelFilter={(value, onChange) => <HotelFilter value={value} onChange={onChange} />}
        actions={(b, reload) => b.status === 'CONFIRMED' && (
          <>
            {b.checkIn <= isoDay(0) && <button type="button" className="btn success sm" disabled={busy} onClick={() => act(b, 'complete', reload)}>Complete</button>}
            {b.checkOut > isoDay(0) && <button type="button" className="btn danger sm" disabled={busy} onClick={() => setCancelling({ booking: b, reload })}>Cancel</button>}
          </>
        )}
      />
      <Modal
        open={Boolean(cancelling)}
        title={cancelling ? `Cancel booking #${cancelling.booking.id}` : ''}
        onClose={() => setCancelling(null)}
        footer={(
          <>
            <button type="button" className="btn secondary" onClick={() => setCancelling(null)} disabled={busy}>Keep booking</button>
            <button type="button" className="btn danger" disabled={busy || reason.trim().length < 3}
              onClick={() => act(cancelling.booking, 'cancel', cancelling.reload, { reason: reason.trim() })}>{busy ? 'Cancelling…' : 'Cancel booking'}</button>
          </>
        )}
      >
        {cancelling && (
          <div className="stack">
            <p>{cancelling.booking.guest.name} · {cancelling.booking.hotel.name} ({cancelling.booking.room.roomType}) · {date(cancelling.booking.checkIn)} → {date(cancelling.booking.checkOut)}</p>
            <Field label="Reason shown to the guest" help="Required, 3–500 characters">
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="e.g. Room unavailable due to maintenance" />
            </Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
