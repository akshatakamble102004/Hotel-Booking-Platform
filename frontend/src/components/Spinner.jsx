export default function Spinner({ label = 'Loading…', full = false, small = false }) {
  if (small) return <span className="spinner sm" role="status" aria-label={label} />;
  return (
    <div className={full ? 'full-center' : 'state'} role="status">
      <div className="spinner" />
      <span className="muted">{label}</span>
    </div>
  );
}
