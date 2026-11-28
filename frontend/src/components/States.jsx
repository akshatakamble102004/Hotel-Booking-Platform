import { Link } from 'react-router-dom';
import Spinner from './Spinner';

export function ErrorState({ message, onRetry }) {
  return (
    <div className="state error" role="alert">
      <div className="icon">⚠️</div>
      <p>{message || 'Something went wrong.'}</p>
      {onRetry && <button type="button" className="btn secondary sm" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function EmptyState({ icon = '🗂️', title, children }) {
  return (
    <div className="state">
      <div className="icon">{icon}</div>
      {title && <h3>{title}</h3>}
      {children && <div>{children}</div>}
    </div>
  );
}

/** Renders loading / error / content for a useApi() result. */
export function AsyncBlock({ state, loadingLabel, children, empty }) {
  if (state.loading && !state.data) return <Spinner label={loadingLabel} />;
  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />;
  if (empty && empty(state.data)) return typeof empty.render === 'function' ? empty.render() : null;
  return children(state.data);
}

export function DemoBadge({ title = 'Seeded demo data, not real-world data' }) {
  return <span className="badge demo" title={title}>DEMO DATA</span>;
}

export function MlUnavailable({ message }) {
  return <div className="notice warn">🤖 {message || 'The ML service is unavailable, so this prediction cannot be shown right now.'}</div>;
}

/** Analytics endpoints answer 404 "Add a hotel first" for managers with no hotels yet. */
export function ManagerError({ message, onRetry }) {
  if (message && message.startsWith('Add a hotel first')) {
    return (
      <EmptyState icon="🏨" title="No hotels yet">
        Analytics appear once you have a hotel with bookings. <Link to="/manager/hotels">Add your first hotel</Link>
      </EmptyState>
    );
  }
  return <ErrorState message={message} onRetry={onRetry} />;
}
