import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { homePathFor, useAuth } from '../../context/AuthContext';
import { money } from '../../utils/format';
import Icon from '../../components/Icon';
import Footer from '../../components/Footer';
import HeroCarousel from '../../components/HeroCarousel';
import RevealSection from '../../components/RevealSection';
import { Field } from '../../components/ui';

const FEATURES = [
  ['recommended', 'Hybrid recommendations', 'Content, collaborative and review-aspect scores combined, with reasons you can read.'],
  ['pricing', 'Dynamic pricing', 'A Q-learning agent sets fair nightly prices from demand, availability and lead time.'],
  ['leaf', 'Transparent green score', 'Energy, water, transport, walkability and reviews — every point explained.'],
  ['map', 'Trip planner & nearby', 'Day-by-day itineraries with OpenStreetMap places, weather and holidays.'],
  ['reviewIntel', 'Review intelligence', 'Sentiment, aspect scores and rating-text inconsistency flags.'],
  ['analytics', 'Manager analytics', 'Cancellation risk, ADR and demand forecasts, neighbourhood growth, inventory alerts.'],
];

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

function Stars({ value }) {
  if (!value) return <span className="muted" style={{ fontSize: '0.8rem' }}>No reviews yet</span>;
  const full = Math.round(Number(value));
  return (
    <span className="star-rating">
      {'★'.repeat(full)}<span className="empty">{'★'.repeat(5 - full)}</span>
      <span className="value">{Number(value).toFixed(1)}</span>
    </span>
  );
}

function HotelResultCard({ hotel }) {
  return (
    <article className="result-card">
      <div className="body">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
          <h3>{hotel.name}</h3>
          {hotel.greenScore != null && <span className="badge green"><Icon name="leaf" /> {Math.round(hotel.greenScore)}</span>}
        </div>
        <small className="muted"><Icon name="location" /> {hotel.neighbourhood}{hotel.city ? `, ${hotel.city}` : ''} {hotel.starRating ? `· ${'★'.repeat(hotel.starRating)} ${hotel.starRating}-star` : ''}</small>
        <Stars value={hotel.avgRating} />
        <div className="footer">
          <span style={{ fontWeight: 700, fontSize: '1.1rem', color: 'var(--navy)' }}>{money(hotel.minPrice)}<small style={{ fontWeight: 400 }}>/night</small></span>
          <Link to="/login" state={{ from: `/traveller/hotels/${hotel.id}` }} className="btn sm">View</Link>
        </div>
      </div>
    </article>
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
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <header className="navbar" style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 100, background: 'transparent', borderBottom: 'none', boxShadow: 'none' }}>
        <div className="navbar-inner">
          <span className="brand" style={{ color: '#fff' }}><Icon name="hotel" /> StayWise</span>
          <div style={{ flex: 1 }} />
          <Link to="/login" className="btn secondary sm" style={{ background: 'rgba(255,255,255,0.08)', borderColor: 'rgba(255,255,255,0.2)', color: '#fff' }}>Log in</Link>
          <Link to="/register" className="btn sm" style={{ background: 'var(--gold)', color: 'var(--navy)' }}>Sign up</Link>
        </div>
      </header>

      <section className="premium-hero">
        <HeroCarousel />
        <div className="premium-hero-overlay" />
        <div className="premium-hero-content">
          <p className="section-label" style={{ color: 'var(--gold-300)' }}>Smart hospitality platform</p>
          <h1>Find your next <em>perfect</em> stay</h1>
          <p>Personalised recommendations, fair dynamic prices and data-driven hotel operations — all on one platform.</p>
          <div className="row" style={{ gap: '0.75rem' }}>
            <Link to="/register" className="btn accent" style={{ padding: '0.7rem 1.75rem', fontSize: '0.95rem' }}>Get started free</Link>
            <Link to="/login" className="btn secondary" style={{ background: 'rgba(255,255,255,0.1)', borderColor: 'rgba(255,255,255,0.3)', color: '#fff', padding: '0.7rem 1.75rem' }}>Sign in</Link>
          </div>
        </div>
      </section>

      <div className="hero-search-wrap">
        <form className="premium-search" onSubmit={handleSearch}>
          <Field label="Search">
            <input
              placeholder="Hotel name, neighbourhood or city…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search hotels"
              style={{ borderRadius: 10 }}
            />
          </Field>
          <button type="submit" className="btn accent" disabled={searching} style={{ borderRadius: 10, minWidth: 120 }}>
            <Icon name="search" /> {searching ? 'Searching…' : 'Search'}
          </button>
        </form>
      </div>

      <main className="container" style={{ flex: 1 }}>
        {searchError && <div className="notice danger" style={{ marginTop: '1.5rem' }}>{searchError}</div>}

        {results && (
          <RevealSection className="page-section">
            <div className="section-head">
              <h2>
                {results.total === 0 ? 'No hotels found' : `${results.total} hotel${results.total === 1 ? '' : 's'} found`}
                {search ? ` for "${search}"` : ''}
              </h2>
              <Link to="/login">Log in to book</Link>
            </div>
            {results.total === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
                <div style={{ fontSize: '2.5rem', color: 'var(--muted)', marginBottom: '0.5rem' }}><Icon name="hotel" /></div>
                <p>No hotels match your search. Try a different name or neighbourhood.</p>
                <button type="button" className="btn secondary sm" onClick={() => { setResults(null); setSearch(''); }}>Clear search</button>
              </div>
            ) : (
              <>
                <div className="grid grid-3" style={{ marginTop: '1rem' }}>
                  {results.items.map((h) => <HotelResultCard key={h.id} hotel={h} />)}
                </div>
                {results.total > 6 && (
                  <p className="muted" style={{ textAlign: 'center', marginTop: '1rem' }}>
                    Showing top 6 of {results.total}. <Link to="/login">Log in</Link> to browse all and filter by price, green score and more.
                  </p>
                )}
              </>
            )}
          </RevealSection>
        )}

        <RevealSection className="page-section">
          <div className="section-head">
            <div>
              <p className="section-label">Why StayWise</p>
              <h2>Intelligent hospitality, transparent by design</h2>
            </div>
          </div>
          <div className="grid grid-3" style={{ marginTop: '1.25rem' }}>
            {FEATURES.map(([icon, title, text]) => (
              <div key={title} className="feature-card">
                <div className="feature-icon"><Icon name={icon} /></div>
                <h3>{title}</h3>
                <p className="muted" style={{ margin: 0, fontSize: '0.9rem', lineHeight: 1.6 }}>{text}</p>
              </div>
            ))}
          </div>
        </RevealSection>

        <RevealSection className="cta-section" style={{ marginTop: '1rem' }}>
          <h2>Ready to discover your next stay?</h2>
          <p>Join StayWise for personalised hotel recommendations, smart pricing and sustainability insights.</p>
          <div className="row" style={{ justifyContent: 'center', gap: '0.75rem' }}>
            <Link to="/register" className="btn accent" style={{ padding: '0.7rem 2rem' }}>Create free account</Link>
            <Link to="/login" className="btn secondary" style={{ background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,0.3)' }}>Sign in</Link>
          </div>
        </RevealSection>

        <p className="muted" style={{ textAlign: 'center', marginTop: '2rem', fontSize: '0.82rem' }}>Academic research prototype. Hotels, reviews and places shown in demo mode are synthetic and labelled as demo data.</p>
      </main>

      <Footer />
    </div>
  );
}
