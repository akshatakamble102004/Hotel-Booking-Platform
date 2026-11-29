import { Link } from 'react-router-dom';
import useApi from '../../hooks/useApi';
import { travellerApi } from '../../services/api';
import { money } from '../../utils/format';
import { ScoreBar } from '../../components/ui';
import Spinner from '../../components/Spinner';
import { DemoBadge, EmptyState, ErrorState } from '../../components/States';
import Icon from '../../components/Icon';

function Score({ label, value }) {
  return (
    <div>
      <div className="row between" style={{ fontSize: '0.8rem' }}><span>{label}</span><span className="mono">{value == null ? 'n/a' : `${Math.round(value * 100)}%`}</span></div>
      <ScoreBar value={value || 0} max={1} tone={value == null ? 'grey' : undefined} />
    </div>
  );
}

export default function Recommendations() {
  const state = useApi(() => travellerApi.recommendations({ limit: 12 }), []);
  if (state.loading && !state.data) return <Spinner label="Computing your hybrid recommendations…" />;
  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />;
  const { items, coldStart, weights, hasPreferences } = state.data;

  return (
    <div className="stack">
      <div className="page-hero">
        <p className="section-label" style={{ color: 'var(--gold-300)' }}>Personalised</p>
        <h1>Recommended for you</h1>
        <p>Hybrid score = content match + collaborative filtering + review aspects.</p>
      </div>
      <div className="card">
        <div className="row between">
          <div>
            <b>Score weights</b>{' '}
            <span className="badge teal">Content {weights.content}</span>{' '}
            <span className="badge blue">Collaborative {weights.collaborative}</span>{' '}
            <span className="badge green">Aspects {weights.aspect}</span>
          </div>
          {coldStart && <span className="badge amber">Cold start: collaborative filtering off until you have rated 2+ stays</span>}
        </div>
        {!hasPreferences && <div className="notice warn" style={{ marginTop: '0.75rem' }}>You have not set preferences yet, so content matching is generic. <Link to="/traveller/profile">Set preferences</Link></div>}
      </div>
      {items.length === 0 ? <EmptyState title="No hotels to recommend yet" /> : (
        <div className="stack">
          {items.map((r, i) => (
            <div key={r.hotelId} className="card grid grid-3" style={{ alignItems: 'center' }}>
              <div>
                <div className="row" style={{ gap: '0.5rem' }}>
                  <span className="badge teal">#{i + 1}</span>
                  <h3 style={{ margin: 0 }}><Link to={`/traveller/hotels/${r.hotelId}`}>{r.hotelName}</Link></h3>
                  {r.hotel.isDemo && <DemoBadge />}
                </div>
                <small><Icon name="location" /> {r.hotel.neighbourhood} · from {money(r.hotel.minPrice)} · ★ {r.hotel.avgRating ?? '—'} · <Icon name="leaf" /> {r.hotel.greenScore != null ? Math.round(r.hotel.greenScore) : '—'}</small>
                <div style={{ marginTop: 6, fontSize: '1.4rem', fontWeight: 800, color: 'var(--primary)' }}>{Math.round(r.score * 100)}% match</div>
              </div>
              <div className="stack" style={{ gap: '0.4rem' }}>
                <Score label="Content" value={r.contentScore} />
                <Score label="Collaborative" value={r.collaborativeScore} />
                <Score label="Aspects" value={r.aspectScore} />
              </div>
              <div>
                <b style={{ fontSize: '0.85rem' }}>Why recommended</b>
                <ul style={{ margin: '0.25rem 0', paddingLeft: '1.1rem', fontSize: '0.88rem' }}>
                  {(r.reasons.length ? r.reasons : ['Good overall match']).map((x) => <li key={x}>{x}</li>)}
                </ul>
                {r.matchedAmenities.length > 0 && <div className="chips">{r.matchedAmenities.map((a) => <span key={a} className="badge green"><Icon name="check" /> {a}</span>)}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
