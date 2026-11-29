import { useState } from 'react';
import useApi from '../../hooks/useApi';
import { adminApi } from '../../services/api';
import Spinner from '../../components/Spinner';
import { EmptyState, ErrorState } from '../../components/States';
import { PageHeader } from '../../components/ui';
import Icon from '../../components/Icon';

const TONE = (action) => (/REJECTED|SUSPENDED|HIDDEN|CANCELLED|DELETED/.test(action) ? 'red' : /APPROVED|CREATED|REACTIVATED|RESTORED|COMPLETED/.test(action) ? 'green' : 'blue');
const label = (a) => a.toLowerCase().replace(/_/g, ' ');

/** Platform activity: registrations, KYC decisions, hotel changes, bookings and admin actions. */
export default function AdminActivity() {
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const state = useApi(() => adminApi.activity({ action: action || undefined, page, pageSize: 50 }), [action, page]);
  const d = state.data;
  return (
    <div className="stack">
      <PageHeader title="Platform activity" subtitle="Who did what, and when. Recorded since the activity log was added." actions={(
        <select style={{ width: 'auto' }} value={action} onChange={(e) => { setPage(1); setAction(e.target.value); }} aria-label="Action">
          <option value="">All actions</option>
          {(d ? d.actions : []).map((a) => <option key={a} value={a}>{label(a)}</option>)}
        </select>
      )} />
      {state.loading && !d && <Spinner />}
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {d && (d.items.length === 0 ? <EmptyState icon={<Icon name="activity" />} title="No activity recorded yet">Registrations, KYC decisions, hotel changes and bookings will appear here.</EmptyState> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
            <tbody>{d.items.map((a) => (
              <tr key={a.id}>
                <td>{new Date(a.createdAt).toLocaleString()}</td>
                <td>{a.actor ? <><b>{a.actor.name}</b><br /><small>{a.actor.role.toLowerCase()}</small></> : <small>system</small>}</td>
                <td><span className={`badge ${TONE(a.action)}`}>{label(a.action)}</span></td>
                <td>{a.entityType ? `${a.entityType.replace('_', ' ')} #${a.entityId}` : '—'}</td>
                <td><small>{Object.entries(a.details || {}).filter(([, v]) => v !== null && v !== '').map(([k, v]) => `${k}: ${v}`).join(' · ')}</small></td>
              </tr>
            ))}</tbody>
          </table>
          <div className="row" style={{ justifyContent: 'center', marginTop: '0.75rem' }}>
            <button type="button" className="btn secondary sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Newer</button>
            <span className="muted">Page {page} of {Math.max(1, Math.ceil(d.total / d.pageSize))}</span>
            <button type="button" className="btn secondary sm" disabled={page * d.pageSize >= d.total} onClick={() => setPage(page + 1)}>Older →</button>
          </div>
        </div>
      ))}
    </div>
  );
}
