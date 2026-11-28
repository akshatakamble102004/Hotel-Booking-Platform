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

export const CHART_COLORS = { primary: '#0f172a', accent: '#c9a96e', green: '#3f7d5c', red: '#b3473f', grey: '#94a3b8', blue: '#3b5b8c' };
