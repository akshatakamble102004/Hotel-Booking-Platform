import { cloneElement, isValidElement, useId } from 'react';

/** Small presentational building blocks shared by all portals. */

export function PageHeader({ title, subtitle, actions, titleStyle }) {
  return (
    <div className="row between" style={{ marginBottom: '1.25rem' }}>
      <div>
        <h1 style={titleStyle}>{title}</h1>
        {subtitle && <p className="muted" style={{ margin: 0 }}>{subtitle}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}

export function StatCard({ label, value, hint, tone }) {
  return (
    <div className={`card stat ${tone || ''}`}>
      <span className="label">{label}</span>
      <span className="value mono">{value}</span>
      {hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export function Field({ label, help, error, children, className = '' }) {
  // Link the label to its control (accessibility + click-to-focus) when the child is a single element.
  const autoId = useId();
  const single = isValidElement(children) && ['input', 'select', 'textarea'].includes(children.type);
  const id = single ? (children.props.id || autoId) : undefined;
  return (
    <div className={`field ${className}`}>
      {label && <label htmlFor={id}>{label}</label>}
      {single ? cloneElement(children, { id }) : children}
      {help && !error && <span className="help">{help}</span>}
      {error && <span className="error">{error}</span>}
    </div>
  );
}

/** Multi-select chips. */
export function ChipSelect({ options, value = [], onChange, labels = {} }) {
  const toggle = (o) => onChange(value.includes(o) ? value.filter((x) => x !== o) : [...value, o]);
  return (
    <div className="chips">
      {options.map((o) => (
        <button type="button" key={o} className={`chip ${value.includes(o) ? 'on' : ''}`} onClick={() => toggle(o)} aria-pressed={value.includes(o)}>
          {labels[o] || o}
        </button>
      ))}
    </div>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button type="button" role="tab" key={t.id} className={active === t.id ? 'active' : ''} aria-selected={active === t.id} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function ScoreBar({ value, max = 5, tone }) {
  const ratio = Math.max(0, Math.min(1, (value || 0) / max));
  const auto = ratio >= 0.7 ? 'green' : ratio >= 0.5 ? 'amber' : 'red';
  return <div className={`bar ${tone || auto}`}><span style={{ width: `${ratio * 100}%` }} /></div>;
}

export function Stars({ value }) {
  if (value == null) return <span className="muted">No ratings</span>;
  return <span title={`${value} / 5`}>{'★'.repeat(Math.round(value))}<span style={{ color: '#e2e8f0' }}>{'★'.repeat(5 - Math.round(value))}</span> <span className="mono">{Number(value).toFixed(1)}</span></span>;
}

export function SentimentBadge({ sentiment }) {
  const tone = { Positive: 'green', Neutral: 'blue', Negative: 'red' }[sentiment] || '';
  return <span className={`badge ${tone}`}>{sentiment || 'Not analysed'}</span>;
}
