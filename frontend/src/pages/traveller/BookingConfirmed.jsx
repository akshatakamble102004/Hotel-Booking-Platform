import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import useApi from '../../hooks/useApi';
import { bookingApi } from '../../services/api';
import Spinner from '../../components/Spinner';
import { ErrorState } from '../../components/States';
import { date, money } from '../../utils/format';
import { useAuth } from '../../context/AuthContext';

/**
 * Shown after a booking is saved. The email message depends on what the server reported:
 * emailSent true  -> the mail server accepted the confirmation
 * emailSent false -> the booking is saved but the email could not be sent
 * undefined       -> the page was reloaded, so the send result is no longer known
 */
export default function BookingConfirmed() {
  const { id } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const booking = useApi(() => bookingApi.get(id), [id]);
  const emailSent = state ? state.emailSent : undefined;

  if (booking.loading && !booking.data) return <Spinner label="Loading your booking…" />;
  if (booking.error) return <ErrorState message={booking.error} onRetry={booking.reload} />;
  const b = booking.data;
  const hotel = b.room.hotel;

  const rows = [
    ['Booking ID', `#${b.id}`],
    ['Hotel', hotel.name],
    ['Hotel address', hotel.address || '—'],
    ['Room type', b.room.roomType],
    ['Check-in', `${date(b.checkIn)}${hotel.checkInTime ? ` · from ${hotel.checkInTime}` : ''}`],
    ['Check-out', `${date(b.checkOut)}${hotel.checkOutTime ? ` · by ${hotel.checkOutTime}` : ''}`],
    ['Number of guests', b.guests],
    ['Number of rooms', 1],
    ['Total amount', money(b.totalPrice)],
    ['Booking status', b.status],
  ];

  return (
    <div className="stack" style={{ maxWidth: 720, margin: '0 auto' }}>
      <div className="card stack" style={{ textAlign: 'center', alignItems: 'center', padding: '2rem 1.5rem' }}>
        <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--green-50)', color: 'var(--green)', display: 'grid', placeItems: 'center', fontSize: '1.9rem' }} aria-hidden="true">✓</div>
        <h1 style={{ marginBottom: 0 }}>Your booking is confirmed!</h1>
        {emailSent === true && (
          <p className="muted" style={{ margin: 0 }}>A confirmation email has been sent to <b style={{ color: 'var(--navy)' }}>{user.email}</b>.</p>
        )}
        {emailSent === false && (
          <div className="notice warn" role="status" style={{ textAlign: 'left', width: '100%' }}>
            Your booking is saved, but we could not send the confirmation email to <b>{user.email}</b> just now.
            The details below are complete, and the booking is not affected.
          </div>
        )}
      </div>

      <div className="card">
        <h3>Booking details</h3>
        <dl className="kv">
          {rows.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </div>

      <div className="row" style={{ justifyContent: 'center' }}>
        <button type="button" className="btn" onClick={() => navigate('/traveller/bookings', { state: { highlight: b.id } })}>View booking details</button>
        <Link to="/traveller/dashboard" className="btn secondary">Back to dashboard</Link>
      </div>
    </div>
  );
}
