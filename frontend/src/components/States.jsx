import { Link } from 'react-router-dom';
import Spinner from './Spinner';
import Icon from './Icon';

export function ErrorState({ message, onRetry }) {
  return (
    <div className="state error" role="alert">
      <div className="icon"><Icon name="warning" /></div>
      <p>{message || 'Something went wrong.'}</p>
      {onRetry && <button type="button" className="btn secondary sm" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function EmptyState({ icon = <Icon name="empty" />, title, children }) {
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
  return <div className="notice warn"><Icon name="ml" /> {message || 'The ML service is unavailable, so this prediction cannot be shown right now.'}</div>;
}

/** Analytics endpoints answer 404 "Add a hotel first" for managers with no hotels yet. */
export function ManagerError({ message, onRetry }) {
  if (message && message.startsWith('Add a hotel first')) {
    return (
      <EmptyState icon={<Icon name="hotel" />} title="No hotels yet">
        Analytics appear once you have a hotel with bookings. <Link to="/manager/hotels">Add your first hotel</Link>
      </EmptyState>
    );
  }
  return <ErrorState message={message} onRetry={onRetry} />;
}
