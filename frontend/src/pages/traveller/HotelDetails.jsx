import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import useApi from '../../hooks/useApi';
import { bookingApi, errorMessage, hotelApi, travellerApi } from '../../services/api';
import { ASPECTS, assetUrl, date, isoDay, money } from '../../utils/format';
import PanoramaViewer from '../../components/PanoramaViewer';
import GreenScoreCard from '../../components/GreenScoreCard';
import NearbyServices from '../../components/NearbyServices';
import PricingBreakdown from '../../components/PricingBreakdown';
import Spinner from '../../components/Spinner';
import { DemoBadge, ErrorState, MlUnavailable } from '../../components/States';
import { Field, ScoreBar, SentimentBadge, Stars, Tabs } from '../../components/ui';
import Icon from '../../components/Icon';

function StayForm({ stay, setStay }) {
  return (
    <div className="card row">
      <Field label="Check-in"><input type="date" min={isoDay(0)} value={stay.checkIn} onChange={(e) => setStay({ ...stay, checkIn: e.target.value })} /></Field>
      <Field label="Check-out"><input type="date" min={stay.checkIn} value={stay.checkOut} onChange={(e) => setStay({ ...stay, checkOut: e.target.value })} /></Field>
      <Field label="Guests"><input type="number" min="1" max="20" value={stay.guests} onChange={(e) => setStay({ ...stay, guests: Number(e.target.value) })} style={{ width: 90 }} /></Field>
    </div>
  );
}

function Rooms({ hotel, stay, activeBooking }) {
  const navigate = useNavigate();
  const [quotes, setQuotes] = useState({});
  const [busy, setBusy] = useState(null);

  async function getQuote(room) {
    if (stay.checkOut <= stay.checkIn) { toast.error('Check-out must be after check-in'); return; }
    if (stay.guests > room.capacity) { toast.error(`This room fits at most ${room.capacity} guests`); return; }
    setBusy(room.id);
    try {
      const q = await hotelApi.quote(hotel.id, room.id, stay);
      setQuotes((all) => ({ ...all, [room.id]: q }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="stack">
      {activeBooking && (
        <div className="notice">
          You already have an active booking at this hotel: <b>#{activeBooking.id}</b>, {date(activeBooking.checkIn)} to {date(activeBooking.checkOut)}.
          You can book again once it is completed or cancelled.
        </div>
      )}
      {hotel.rooms.map((room) => {
        const q = quotes[room.id];
        const stale = q && (q.checkIn !== stay.checkIn || q.checkOut !== stay.checkOut || q.guests !== stay.guests);
        return (
          <div key={room.id} className="card">
            <div className="row between">
              <div>
                <h3 style={{ margin: 0 }}>{room.roomType}</h3>
                <small><Icon name="users" /> up to {room.capacity} · {room.amenities.join(' · ')}</small>
              </div>
              <div className="row">
                <div style={{ textAlign: 'right' }}><small>base</small> <b>{money(room.basePrice)}</b><small>/night</small></div>
                <button type="button" className="btn secondary" onClick={() => getQuote(room)} disabled={busy === room.id}>{busy === room.id ? 'Pricing…' : 'Check price'}</button>
              </div>
            </div>
            {q && !stale && (
              <div style={{ marginTop: '0.9rem' }}>
                <div className="divider" />
                {q.available ? (
                  <div className="grid grid-2">
                    <PricingBreakdown quote={q} />
                    <div className="stack" style={{ justifyContent: 'center', alignItems: 'flex-start' }}>
                      <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>{money(q.totalPrice)}</div>
                      <small>{q.nights.length} night(s), {q.guests} guest(s)</small>
                      {activeBooking
                        ? <small className="muted">Already booked at this hotel</small>
                        : <button type="button" className="btn" onClick={() => navigate('/traveller/booking', { state: { quote: q } })}>Book now</button>}
                    </div>
                  </div>
                ) : <div className="notice danger">Sold out on {q.unavailableDates.map(date).join(', ')}. Try other dates.</div>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ReviewInsights({ hotel }) {
  const [page, setPage] = useState(1);
  const reviews = useApi(() => hotelApi.reviews(hotel.id, { page, pageSize: 6 }), [hotel.id, page]);
  const [form, setForm] = useState({ rating: 5, title: '', text: '' });
  const [analysis, setAnalysis] = useState(null);
  const [busy, setBusy] = useState(false);
  const aspects = Object.fromEntries((hotel.aspectScores || []).map((a) => [a.aspect, a]));

  async function analyse() {
    setBusy(true);
    try { setAnalysis(await travellerApi.analyzeReview({ text: form.text, rating: form.rating })); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  }
  async function submit(e) {
    e.preventDefault();
    if (form.text.trim().length < 20) { toast.error('Please write at least 20 characters'); return; }
    setBusy(true);
    try {
      const r = await hotelApi.submitReview(hotel.id, form);
      toast.success(r.flagged ? 'Review submitted and flagged for moderation (rating and text disagree).' : 'Thanks for your review!');
      setForm({ rating: 5, title: '', text: '' });
      setAnalysis(null);
      reviews.reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  }

  const data = reviews.data;
  const total = data ? Object.values(data.sentimentSummary).reduce((s, n) => s + n, 0) : 0;
  return (
    <div className="stack">
      <div className="grid grid-2">
        <div className="card">
          <h3><Icon name="reviewIntel" /> Aspect scores</h3>
          <small>From sentence-level sentiment of guest reviews.</small>
          <div className="stack" style={{ gap: '0.6rem', marginTop: '0.75rem' }}>
            {ASPECTS.map((a) => (
              <div key={a}>
                <div className="row between" style={{ fontSize: '0.9rem' }}><span>{a}</span><span className="mono">{aspects[a] ? `${Number(aspects[a].score).toFixed(1)}/5` : 'no mentions'} <small>{aspects[a] ? `(${aspects[a].numberOfSentences} sentences)` : ''}</small></span></div>
                <ScoreBar value={aspects[a] ? Number(aspects[a].score) : 0} />
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <h3><Icon name="sentiment" /> Review sentiment</h3>
          {data && (
            <div className="stack" style={{ gap: '0.5rem' }}>
              {['Positive', 'Neutral', 'Negative'].map((s) => (
                <div key={s}>
                  <div className="row between"><SentimentBadge sentiment={s} /><span className="mono">{data.sentimentSummary[s]} ({total ? Math.round((data.sentimentSummary[s] / total) * 100) : 0}%)</span></div>
                  <ScoreBar value={data.sentimentSummary[s]} max={total || 1} tone={{ Positive: 'green', Neutral: 'amber', Negative: 'red' }[s]} />
                </div>
              ))}
              <div className="notice warn"><Icon name="flag" /> {data.flaggedCount} review(s) flagged for a potential rating-text inconsistency. Flagged reviews are kept for moderation, not deleted.</div>
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header"><h3><Icon name="reviews" /> Guest reviews</h3>{data && <small>{data.total} reviews</small>}</div>
        {reviews.loading && !data && <Spinner />}
        {reviews.error && <ErrorState message={reviews.error} onRetry={reviews.reload} />}
        {data && (
          <div className="stack">
            {data.items.map((r) => (
              <div key={r.id} style={{ borderBottom: '1px solid var(--border)', paddingBottom: '0.75rem' }}>
                <div className="row between">
                  <div className="row" style={{ gap: '0.5rem' }}>
                    <Stars value={r.rating} /><b>{r.title}</b>
                  </div>
                  <div className="row" style={{ gap: '0.35rem' }}>
                    <SentimentBadge sentiment={r.sentiment} />
                    {r.flagged && <span className="badge red" title={`Inconsistency score ${r.inconsistencyScore}`}><Icon name="flag" /> Rating-text inconsistency</span>}
                    {r.isDemo && <DemoBadge />}
                  </div>
                </div>
                <p style={{ margin: '0.35rem 0' }}>{r.text}</p>
                <small>{r.author ? r.author.name : 'Guest'} · {date(r.createdAt)}</small>
              </div>
            ))}
            <div className="row" style={{ justifyContent: 'center' }}>
              <button type="button" className="btn secondary sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Newer</button>
              <button type="button" className="btn secondary sm" disabled={page * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>Older →</button>
            </div>
          </div>
        )}
      </div>

      <form className="card stack" onSubmit={submit}>
        <h3><Icon name="review" /> Write a review · AI analysis</h3>
        <div className="form-grid">
          <Field label="Rating"><select value={form.rating} onChange={(e) => setForm({ ...form, rating: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'★'.repeat(n)} ({n})</option>)}</select></Field>
          <Field label="Title"><input value={form.title} maxLength={200} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <Field label="Your review" className="full" help="Try a 5-star rating with a negative text to see inconsistency detection.">
            <textarea value={form.text} maxLength={5000} onChange={(e) => setForm({ ...form, text: e.target.value })} />
          </Field>
        </div>
        <div className="row">
          <button type="button" className="btn secondary" onClick={analyse} disabled={busy || form.text.trim().length < 3}>Analyse only</button>
          <button type="submit" className="btn" disabled={busy}>Submit review</button>
        </div>
        {analysis && (
          <div className="notice">
            <div className="row"><b>Sentiment:</b> <SentimentBadge sentiment={analysis.sentiment} /> <small>confidence {Math.round(analysis.confidence * 100)}% · model {analysis.model}</small></div>
            {Object.keys(analysis.aspects).length > 0 && <div style={{ marginTop: 6 }}><b>Aspects:</b> {Object.entries(analysis.aspects).map(([a, v]) => `${a} ${v.score}/5`).join(' · ')}</div>}
            {analysis.inconsistency && (
              <div style={{ marginTop: 6 }}>
                <b>Rating-text consistency:</b> {analysis.inconsistency.flagged
                  ? <span className="badge red"><Icon name="flag" /> {analysis.inconsistency.reason}</span>
                  : <span className="badge green">Consistent</span>} <small>(score {analysis.inconsistency.score})</small>
              </div>
            )}
          </div>
        )}
      </form>
    </div>
  );
}

export default function HotelDetails() {
  const { id } = useParams();
  const [tab, setTab] = useState('rooms');
  const [stay, setStay] = useState({ checkIn: isoDay(7), checkOut: isoDay(9), guests: 2 });
  const [tour, setTour] = useState(null);
  const state = useApi(() => hotelApi.get(id), [id]);
  const favs = useApi(() => travellerApi.favourites(), []);
  const active = useApi(() => bookingApi.activeAtHotel(id), [id]);

  if (state.loading && !state.data) return <Spinner label="Loading hotel…" />;
  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />;
  const hotel = state.data;
  const isFav = (favs.data || []).some((f) => f.id === hotel.id);
  const tours = [{ key: 'hotel', label: 'Lobby', url: hotel.panoramaUrl }, ...hotel.rooms.map((r) => ({ key: `room-${r.id}`, label: r.roomType, url: r.panoramaUrl }))].filter((t) => t.url);
  const activeTour = tours.find((t) => t.key === tour) || tours[0];
  const minPrice = hotel.rooms.length ? Math.min(...hotel.rooms.map((r) => Number(r.basePrice))) : null;

  async function toggleFav() {
    try {
      if (isFav) await travellerApi.removeFavourite(hotel.id); else await travellerApi.addFavourite(hotel.id);
      favs.reload();
    } catch (err) { toast.error(errorMessage(err)); }
  }

  return (
    <div className="stack">
      <div className="card" style={{ padding: 0, overflow: 'hidden', borderRadius: 'var(--radius-lg)', border: 'none', boxShadow: '0 4px 24px rgba(15,23,42,0.1)' }}>
        <div style={{ height: 320, background: `var(--surface-2) url(${assetUrl(hotel.imageUrl)}) center/cover`, position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(to top, rgba(15,23,42,0.5) 0%, transparent 60%)' }} />
        </div>
        <div style={{ padding: '1.25rem 1.5rem' }} className="row between">
          <div>
            <div className="row" style={{ gap: '0.5rem' }}>
              <h1 style={{ margin: 0, fontFamily: 'var(--font-display)', fontWeight: 600 }}>{hotel.name}</h1>
              {hotel.starRating && <span className="badge amber">{'★'.repeat(hotel.starRating)} hotel</span>}
              {hotel.isDemo && <DemoBadge title="Fictional demo property placed in a real neighbourhood" />}
            </div>
            <div className="muted"><Icon name="location" /> {hotel.address} · {hotel.neighbourhood}, {hotel.city}</div>
            <div className="row" style={{ gap: '0.75rem', marginTop: 4 }}>
              <Stars value={hotel.avgRating} /><small>{hotel.reviewCount} reviews</small>
              {hotel.greenScore && <span className="badge green"><Icon name="leaf" /> Green {Math.round(hotel.greenScore.score)}/100</span>}
              <small>Check-in {hotel.checkInTime} · Check-out {hotel.checkOutTime} · Free cancellation up to {hotel.freeCancellationHours}h before</small>
            </div>
          </div>
          <div className="row">
            <button type="button" className="btn secondary" onClick={toggleFav}>{isFav ? <><Icon name="heart"  filled /> Saved</> : <><Icon name="heart" /> Save</>}</button>
            {active.data ? (
              <div className="stack" style={{ alignItems: 'flex-end', gap: '0.35rem' }}>
                <span className="badge amber">Already booked</span>
                <small>Booking #{active.data.id} · {date(active.data.checkIn)} to {date(active.data.checkOut)}</small>
                <Link to="/traveller/bookings" state={{ highlight: active.data.id }} className="btn sm">View my booking</Link>
              </div>
            ) : (
              <button type="button" className="btn" onClick={() => setTab('rooms')}>From {money(minPrice)} · Book</button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-3">
        <div className="card span-2">
          <div className="card-header">
            <h3><Icon name="globe" /> 360° virtual tour</h3>
            <div className="chips">{tours.map((t) => <button type="button" key={t.key} className={`chip ${activeTour && activeTour.key === t.key ? 'on' : ''}`} onClick={() => setTour(t.key)}>{t.label}</button>)}</div>
          </div>
          <PanoramaViewer src={activeTour && activeTour.url} caption={activeTour && `${hotel.name} · ${activeTour.label}`} isDemo={activeTour && activeTour.url.includes('/panoramas/demo-')} />
          <small>Drag to look around, scroll or use the toolbar to zoom.</small>
        </div>
        <div className="card">
          <h3>About</h3>
          <p>{hotel.description}</p>
          <h3>Amenities</h3>
          <div className="chips">{hotel.amenities.map((a) => <span key={a} className="badge teal">{a}</span>)}</div>
        </div>
      </div>

      <Tabs active={tab} onChange={setTab} tabs={[{ id: 'rooms', label: <><Icon name="room" /> Rooms & prices</> }, { id: 'reviews', label: <><Icon name="reviews" /> Reviews & AI analysis</> }, { id: 'green', label: <><Icon name="leaf" /> Green score</> }, { id: 'nearby', label: <><Icon name="location" /> Nearby & map</> }]} />
      {tab === 'rooms' && (
        <div className="stack">
          <StayForm stay={stay} setStay={setStay} />
          {hotel.rooms.length === 0 ? <p className="muted">No rooms listed yet.</p> : <Rooms hotel={hotel} stay={stay} activeBooking={active.data} />}
        </div>
      )}
      {tab === 'reviews' && <ReviewInsights hotel={hotel} />}
      {tab === 'green' && (hotel.greenScore ? <GreenScoreCard greenScore={hotel.greenScore} /> : <MlUnavailable message="The green score for this hotel has not been computed yet." />)}
      {tab === 'nearby' && <NearbyServices hotelId={hotel.id} />}
    </div>
  );
}
