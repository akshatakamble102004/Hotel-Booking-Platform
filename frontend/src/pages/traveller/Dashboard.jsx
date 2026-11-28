import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import useApi from '../../hooks/useApi';
import { travellerApi } from '../../services/api';
import { date, money } from '../../utils/format';
import HotelCard from '../../components/HotelCard';
import NearbyServices from '../../components/NearbyServices';
import Spinner from '../../components/Spinner';
import { EmptyState, ErrorState, MlUnavailable } from '../../components/States';

export default function TravellerDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const state = useApi(() => travellerApi.dashboard(), []);

  if (state.loading && !state.data) return <Spinner label="Loading your dashboard…" />;
  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />;
  const { upcoming, recent, favourites, greenest, recommended } = state.data;

  return (
    <div className="stack" style={{ gap: '1.5rem' }}>
      <section className="hero">
        <h1>Welcome back, {user.name.split(' ')[0]} 👋</h1>
        <p>Where are you staying next?</p>
        <form className="row" onSubmit={(e) => { e.preventDefault(); navigate(`/traveller/hotels?search=${encodeURIComponent(search)}`); }}>
          <input style={{ maxWidth: 420, background: 'white' }} placeholder="Search by hotel, area or city…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search hotels" />
          <button type="submit" className="btn" style={{ background: 'var(--accent)', color: 'var(--primary)' }}>Search</button>
          <Link to="/traveller/planner" className="btn secondary">🗺️ Plan a trip</Link>
        </form>
      </section>

      <div className="grid grid-3">
        <div className="card span-2">
          <h3>🧳 Upcoming stay</h3>
          {upcoming ? (
            <div className="row between">
              <div>
                <h2 style={{ marginBottom: 4 }}>{upcoming.room.hotel.name}</h2>
                <div className="muted">{upcoming.room.roomType} · {date(upcoming.checkIn)} → {date(upcoming.checkOut)} · {upcoming.guests} guest(s)</div>
                <div style={{ marginTop: 6 }}><b>{money(upcoming.totalPrice)}</b> total</div>
              </div>
              <div className="row">
                <Link className="btn secondary" to={`/traveller/hotels/${upcoming.room.hotel.id}`}>Hotel & nearby</Link>
                <Link className="btn" to="/traveller/bookings">Manage</Link>
              </div>
            </div>
          ) : <EmptyState icon="🛎️" title="No upcoming stays"><Link to="/traveller/hotels">Find a hotel</Link></EmptyState>}
        </div>
        <div className="card">
          <h3>🕘 Recent bookings</h3>
          {recent.length === 0 ? <p className="muted">No bookings yet.</p> : (
            <ul style={{ margin: 0, paddingLeft: '1rem' }}>
              {recent.map((b) => (
                <li key={b.id} style={{ marginBottom: 6 }}>
                  {b.room.hotel.name} <small>· {date(b.checkIn)} · <span className={`badge ${b.status === 'CANCELLED' ? 'red' : b.status === 'CONFIRMED' ? 'teal' : ''}`}>{b.status}</span></small>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <section>
        <div className="row between"><h2>✨ Recommended for you</h2><Link to="/traveller/recommendations">See all & why</Link></div>
        {recommended.error ? <MlUnavailable message={recommended.error} /> : (
          <>
            {recommended.coldStart && <div className="notice" style={{ marginBottom: '0.75rem' }}>New here? Recommendations use your preferences and review aspects until you have rated a few stays. <Link to="/traveller/profile">Set your preferences</Link></div>}
            <div className="grid grid-4">
              {recommended.items.map((r) => <HotelCard key={r.hotelId} hotel={r.hotel} reasons={r.reasons} score={r.score} />)}
            </div>
          </>
        )}
      </section>

      <div className="grid grid-2">
        <section className="card">
          <h3>❤️ Favourite hotels</h3>
          {favourites.length === 0 ? <p className="muted">Tap the heart on any hotel to save it here.</p> : (
            <table><tbody>
              {favourites.map((h) => (
                <tr key={h.id}><td><Link to={`/traveller/hotels/${h.id}`}>{h.name}</Link></td><td><small>{h.neighbourhood}</small></td><td className="mono">{money(h.minPrice)}</td></tr>
              ))}
            </tbody></table>
          )}
        </section>
        <section className="card">
          <h3>🌿 Greenest stays</h3>
          <table><tbody>
            {greenest.map((h) => (
              <tr key={h.id}><td><Link to={`/traveller/hotels/${h.id}`}>{h.name}</Link></td><td><span className="badge green">{Math.round(h.greenScore)}/100</span></td></tr>
            ))}
          </tbody></table>
        </section>
      </div>

      {upcoming && <NearbyServices hotelId={upcoming.room.hotel.id} compact />}
    </div>
  );
}
