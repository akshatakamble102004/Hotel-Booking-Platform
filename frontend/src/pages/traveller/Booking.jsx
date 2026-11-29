import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { bookingApi, errorMessage, hotelApi } from '../../services/api';
import { date, money } from '../../utils/format';
import PricingBreakdown from '../../components/PricingBreakdown';
import Spinner from '../../components/Spinner';
import { EmptyState, ErrorState } from '../../components/States';
import Icon from '../../components/Icon';

/**
 * Booking confirmation. Uses the quote passed from the hotel page, or re-quotes from
 * ?hotelId&roomId&checkIn&checkOut&guests. Availability is re-checked by the server
 * inside a locking transaction, so a sold-out room is reported here even if it looked free.
 */
export default function Booking() {
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [quote, setQuote] = useState(location.state && location.state.quote);
  const [loading, setLoading] = useState(!quote);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(null);

  const requote = async (q = quote) => {
    const p = q ? { hotelId: q.hotelId, roomId: q.roomId, checkIn: q.checkIn, checkOut: q.checkOut, guests: q.guests } : Object.fromEntries(params);
    if (!p.hotelId || !p.roomId) { setLoading(false); return; }
    setLoading(true);
    setError(null);
    setConflict(null);
    try {
      setQuote(await hotelApi.quote(p.hotelId, p.roomId, { checkIn: p.checkIn, checkOut: p.checkOut, guests: p.guests }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!quote) requote(null); }, []);

  async function confirm() {
    setBusy(true);
    setConflict(null);
    try {
      const booking = await bookingApi.create(quote.quoteToken);
      // Booking is saved; the confirmation page reports whether the email was sent.
      navigate(`/traveller/bookings/${booking.id}/confirmed`, { replace: true, state: { emailSent: booking.confirmationEmailSent } });
    } catch (err) {
      setConflict(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Spinner label="Preparing your quote…" />;
  if (error) return <ErrorState message={error} onRetry={() => requote()} />;
  if (!quote) return <EmptyState icon={<Icon name="room" />} title="Nothing to book yet"><Link to="/traveller/hotels">Choose a hotel and room first</Link></EmptyState>;

  return (
    <div className="stack" style={{ maxWidth: 820 }}>
      <div className="page-hero">
        <p className="section-label" style={{ color: 'var(--gold-300)' }}>Checkout</p>
        <h1>Confirm your booking</h1>
        <p>Review the dynamic price before confirming.</p>
      </div>
      <div className="card">
        <h2>{quote.hotelName}</h2>
        <dl className="kv">
          <dt>Room</dt><dd>{quote.roomType}</dd>
          <dt>Dates</dt><dd>{date(quote.checkIn)} → {date(quote.checkOut)} ({quote.nights.length} night{quote.nights.length > 1 ? 's' : ''})</dd>
          <dt>Guests</dt><dd>{quote.guests}</dd>
        </dl>
      </div>
      <div className="card">
        <h3><Icon name="receipt" /> Price breakdown</h3>
        {quote.available ? <PricingBreakdown quote={quote} /> : <div className="notice danger">This room is sold out for these dates.</div>}
      </div>
      {conflict && (
        <div className="notice danger" role="alert">
          {conflict}{' '}
          <button type="button" className="btn secondary sm" onClick={() => requote()}>Get a new quote</button>{' '}
          <Link to={`/traveller/hotels/${quote.hotelId}`}>Choose other dates</Link>
        </div>
      )}
      <div className="row between card">
        <div><small>Total to pay at the hotel</small><div style={{ fontSize: '1.6rem', fontWeight: 800 }}>{money(quote.totalPrice)}</div></div>
        <div className="row">
          <Link className="btn secondary" to={`/traveller/hotels/${quote.hotelId}`}>Back</Link>
          <button type="button" className="btn" onClick={confirm} disabled={busy || !quote.available || !quote.quoteToken}>{busy ? 'Confirming…' : 'Confirm booking'}</button>
        </div>
      </div>
    </div>
  );
}
