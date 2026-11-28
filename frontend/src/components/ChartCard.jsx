/** Card wrapper for charts with an accessible caption. */
export default function ChartCard({ title, subtitle, children, actions, height = 260 }) {
  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h3>{title}</h3>
          {subtitle && <small>{subtitle}</small>}
        </div>
        {actions}
      </div>
      <div style={{ width: '100%', height }}>{children}</div>
    </div>
  );
}

export const CHART_COLORS = { primary: '#0f5c63', accent: '#c8873a', green: '#2f8a4c', red: '#c2413b', grey: '#9aa3ad', blue: '#3b6fb6' };
