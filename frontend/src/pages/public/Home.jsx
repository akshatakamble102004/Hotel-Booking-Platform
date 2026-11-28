import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { homePathFor, useAuth } from '../../context/AuthContext';
import { money } from '../../utils/format';

const FEATURES = [
  ['🤝', 'Hybrid recommendations', 'Content, collaborative and review-aspect scores combined, with reasons you can read.'],
  ['💹', 'Dynamic pricing', 'A Q-learning agent sets fair nightly prices from demand, availability and lead time.'],
  ['🌿', 'Transparent green score', 'Energy, water, transport, walkability and reviews — every point explained.'],
  ['🗺️', 'Trip planner & nearby', 'Day-by-day itineraries with OpenStreetMap places, weather and holidays.'],
  ['🔎', 'Review intelligence', 'Sentiment, aspect scores and rating-text inconsistency flags.'],
  ['📊', 'Manager analytics', 'Cancellation risk, ADR and demand forecasts, neighbourhood growth, inventory alerts.'],
];

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

function Stars({ value }) {
  if (!value) return <span className="muted" style={{ fontSize: '0.8rem' }}>No reviews yet</span>;
  const full = Math.round(Number(value));
  return <span style={{ color: '#b08f52', fontSize: '0.9rem' }}>{'★'.repeat(full)}{'☆'.repeat(5 - full)} <span style={{ color: 'inherit', fontSize: '0.78rem', opacity: 0.75 }}>{Number(value).toFixed(1)}</span></span>;
}

function HotelResultCard({ hotel }) {
  return (
    <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
        <h3 style={{ margin: 0, fontSize: '1rem' }}>{hotel.name}</h3>
        {hotel.greenScore != null && <span className="badge green" style={{ flexShrink: 0 }}>🌿 {Math.round(hotel.greenScore)}</span>}
      </div>
      <small style={{ color: 'var(--muted)' }}>📍 {hotel.neighbourhood}{hotel.city ? `, ${hotel.city}` : ''} · {'★'.repeat(hotel.starRating || 0)} {hotel.starRating ? `${hotel.starRating}-star` : ''}</small>
      <Stars value={hotel.avgRating} />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.25rem' }}>
        <span style={{ fontWeight: 700 }}>{money(hotel.minPrice)}<small style={{ fontWeight: 400 }}>/night</small></span>
        <Link to="/login" state={{ from: `/traveller/hotels/${hotel.id}` }} className="btn sm">View →</Link>
      </div>
    </div>
  );
}

export default function Home() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(null);

  if (!loading && user) return <Navigate to={homePathFor(user)} replace />;

  async function handleSearch(e) {
    e.preventDefault();
    const q = search.trim();
    if (!q) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await fetch(`${API_URL}/hotels?search=${encodeURIComponent(q)}&pageSize=6&sort=rating`);
      const json = await res.json();
      if (json.success) setResults(json.data);
      else setSearchError(json.message || 'Search failed');
    } catch {
      setSearchError('Cannot reach the server. Is the backend running?');
    } finally {
      setSearching(false);
    }
  }

  return (
    <>
      <header className="navbar">
        <div className="navbar-inner">
          <span className="brand">🏨 StayWise</span>
          <div style={{ flex: 1 }} />
          <Link to="/login" className="btn secondary sm">Log in</Link>
          <Link to="/register" className="btn sm">Sign up</Link>
        </div>
      </header>
      <main className="container stack" style={{ gap: '1.5rem' }}>
        <section className="hero">
          <h1>Smart hospitality for travellers and hotel managers</h1>
          <p>Personalised stays, fair dynamic prices and data-driven hotel operations on one platform.</p>
          <form className="row" onSubmit={handleSearch} style={{ marginTop: '0.5rem' }}>
            <input
              style={{ flex: 2, minWidth: 220, background: 'rgba(255,255,255,0.15)', color: 'white', border: '1px solid rgba(255,255,255,0.4)', '::placeholder': { color: 'rgba(255,255,255,0.7)' } }}
              placeholder="Search hotels by name, area or city…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search hotels"
            />
            <button type="submit" className="btn" style={{ background: 'var(--accent)', color: 'var(--primary)' }} disabled={searching}>
              {searching ? 'Searching…' : 'Search'}
            </button>
            <Link to="/register" className="btn secondary">Sign up free</Link>
          </form>
        </section>

        {searchError && (
          <div className="notice danger">{searchError}</div>
        )}

        {results && (
          <section className="stack" style={{ gap: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0 }}>
                {results.total === 0 ? 'No hotels found' : `${results.total} hotel${results.total === 1 ? '' : 's'} found`}
                {search ? ` for "${search}"` : ''}
              </h2>
              <Link to="/login" className="btn secondary sm">Log in to book</Link>
            </div>
            {results.total === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: '2rem' }}>
                <div style={{ fontSize: '2rem' }}>🏨</div>
                <p>No hotels match your search. Try a different name or neighbourhood.</p>
                <button type="button" className="btn secondary sm" onClick={() => { setResults(null); setSearch(''); }}>Clear search</button>
              </div>
            ) : (
              <>
                <div className="grid grid-3">
                  {results.items.map((h) => <HotelResultCard key={h.id} hotel={h} />)}
                </div>
                {results.total > 6 && (
                  <p className="muted" style={{ textAlign: 'center' }}>
                    Showing top 6 of {results.total}. <Link to="/login">Log in</Link> to browse all and filter by price, green score and more.
                  </p>
                )}
              </>
            )}
          </section>
        )}

        <section className="grid grid-3">
          {FEATURES.map(([icon, title, text]) => (
            <div key={title} className="card">
              <div style={{ fontSize: '1.6rem' }}>{icon}</div>
              <h3>{title}</h3>
              <p className="muted" style={{ margin: 0 }}>{text}</p>
            </div>
          ))}
        </section>
        <p className="muted" style={{ textAlign: 'center' }}>Academic research prototype. Hotels, reviews and places shown in demo mode are synthetic and labelled as demo data.</p>
      </main>
    </>
  );
}
