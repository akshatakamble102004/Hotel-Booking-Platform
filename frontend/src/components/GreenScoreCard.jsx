import { ScoreBar } from './ui';
import Icon from './Icon';

/** Transparent Green Score: total plus every component, its points and the evidence behind it. */
export default function GreenScoreCard({ greenScore }) {
  if (!greenScore) return <div className="card"><h3><Icon name="leaf" /> Green score</h3><p className="muted">Not computed yet (run the refresh job with the ML service running).</p></div>;
  const score = Number(greenScore.score);
  const components = (greenScore.componentValues && greenScore.componentValues.components) || {};
  const color = score >= 75 ? 'var(--green)' : score >= 50 ? 'var(--amber)' : 'var(--red)';
  return (
    <div className="card">
      <div className="row" style={{ alignItems: 'center', marginBottom: '0.75rem' }}>
        <div className="score-ring" style={{ background: `conic-gradient(${color} ${score * 3.6}deg, var(--surface-2) 0)` }}>
          <div className="score-ring" style={{ width: 70, height: 70, background: 'white', fontSize: '1.3rem' }}>{Math.round(score)}</div>
        </div>
        <div>
          <h3 style={{ margin: 0 }}><Icon name="leaf" /> Green score: {Math.round(score)}/100</h3>
          <small>Rule-based and explainable — five components worth 20 points each.</small>
        </div>
      </div>
      <div className="stack" style={{ gap: '0.65rem' }}>
        {Object.entries(components).map(([key, c]) => (
          <div key={key}>
            <div className="row between" style={{ fontSize: '0.9rem' }}>
              <span>{c.label}</span>
              <span className="mono"><b>{c.points}</b>/{c.max}</span>
            </div>
            <ScoreBar value={c.points} max={c.max} />
            {c.evidence && c.evidence.length > 0 && <small>{c.evidence.join(' · ')}</small>}
          </div>
        ))}
      </div>
    </div>
  );
}
