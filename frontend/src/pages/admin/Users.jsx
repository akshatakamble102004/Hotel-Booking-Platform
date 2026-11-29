import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import useApi, { useDebounce } from '../../hooks/useApi';
import { adminApi, errorMessage } from '../../services/api';
import { date } from '../../utils/format';
import { ConfirmDialog } from '../../components/Modal';
import Spinner from '../../components/Spinner';
import { DemoBadge, EmptyState, ErrorState } from '../../components/States';
import { PageHeader, StatCard, Tabs } from '../../components/ui';
import Icon from '../../components/Icon';

const KYC_TONE = { APPROVED: 'green', PENDING: 'amber', REJECTED: 'red' };

function AllUsers({ onToggle }) {
  const [filters, setFilters] = useState({ role: 'ALL', status: '', search: '' });
  const [page, setPage] = useState(1);
  const search = useDebounce(filters.search);
  const state = useApi(() => adminApi.users({ role: filters.role, status: filters.status || undefined, search: search || undefined, page, pageSize: 25 }), [filters.role, filters.status, search, page]);
  const set = (k) => (e) => { setPage(1); setFilters({ ...filters, [k]: e.target.value }); };
  const d = state.data;
  return (
    <div className="stack">
      {d && (
        <div className="grid grid-3">
          <StatCard label="Travellers" value={d.roleCounts.TRAVELLER || 0} />
          <StatCard label="Managers" value={d.roleCounts.MANAGER || 0} />
          <StatCard label="Administrators" value={d.roleCounts.ADMIN || 0} />
        </div>
      )}
      <div className="card row">
        <input style={{ flex: 2, minWidth: 200 }} placeholder="Search name or email" value={filters.search} onChange={set('search')} aria-label="Search users" />
        <select style={{ width: 'auto' }} value={filters.role} onChange={set('role')} aria-label="Role">
          <option value="ALL">All roles</option><option value="TRAVELLER">Travellers</option><option value="MANAGER">Managers</option><option value="ADMIN">Administrators</option>
        </select>
        <select style={{ width: 'auto' }} value={filters.status} onChange={set('status')} aria-label="Account status">
          <option value="">Active & suspended</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option>
        </select>
      </div>
      {state.loading && !d && <Spinner />}
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {d && (d.items.length === 0 ? <EmptyState icon={<Icon name="users" />} title="No users match" /> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>#</th><th>Name</th><th>Role</th><th>KYC</th><th>Bookings</th><th>Registered</th><th>Account</th><th /></tr></thead>
            <tbody>{d.items.map((u) => (
              <tr key={u.id} className={u.isActive ? '' : 'danger-row'}>
                <td className="mono">{u.id}</td>
                <td><b>{u.name}</b> {u.isDemo && <DemoBadge />}<br /><small>{u.email}</small></td>
                <td>{u.role}</td>
                <td>{u.managerStatus ? <span className={`badge ${KYC_TONE[u.managerStatus]}`}>{u.managerStatus}</span> : '—'}</td>
                <td className="mono">{u.bookings}</td>
                <td>{date(u.createdAt)}</td>
                <td><span className={`badge ${u.isActive ? 'green' : 'red'}`}>{u.isActive ? 'Active' : 'Suspended'}</span></td>
                <td>{u.role !== 'ADMIN' && <button type="button" className={`btn sm ${u.isActive ? 'danger' : 'success'}`} onClick={() => onToggle(u, state.reload)}>{u.isActive ? 'Suspend' : 'Reactivate'}</button>}</td>
              </tr>
            ))}</tbody>
          </table>
          <div className="row" style={{ justifyContent: 'center', marginTop: '0.75rem' }}>
            <button type="button" className="btn secondary sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Previous</button>
            <span className="muted">Page {page} of {Math.max(1, Math.ceil(d.total / d.pageSize))}</span>
            <button type="button" className="btn secondary sm" disabled={page * d.pageSize >= d.total} onClick={() => setPage(page + 1)}>Next →</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function Managers({ onToggle }) {
  const [status, setStatus] = useState('ALL');
  const [search, setSearch] = useState('');
  const q = useDebounce(search);
  const state = useApi(() => adminApi.managers({ status, search: q || undefined }), [status, q]);
  return (
    <div className="stack">
      <div className="card row">
        <input style={{ flex: 2, minWidth: 200 }} placeholder="Search manager name or email" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search managers" />
        <select style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="KYC status">
          <option value="ALL">All KYC statuses</option><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option>
        </select>
      </div>
      {state.loading && !state.data && <Spinner />}
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {state.data && (state.data.length === 0 ? <EmptyState icon={<Icon name="hotel" />} title="No managers match" /> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Manager</th><th>KYC status</th><th>Latest application</th><th>Hotels</th><th>Room types</th><th>Account</th><th /></tr></thead>
            <tbody>{state.data.map((m) => (
              <tr key={m.id} className={m.isActive ? '' : 'danger-row'}>
                <td><b>{m.name}</b> {m.isDemo && <DemoBadge />}<br /><small>{m.email}{m.phone ? ` · ${m.phone}` : ''}</small></td>
                <td><span className={`badge ${KYC_TONE[m.managerStatus]}`}>{m.managerStatus}</span></td>
                <td>{m.latestKyc
                  ? <><b>{m.latestKyc.businessName}</b><br /><small>submitted {date(m.latestKyc.createdAt)}{m.latestKyc.reviewReason ? ` · "${m.latestKyc.reviewReason}"` : ''}</small></>
                  : <small>No documents submitted yet</small>}</td>
                <td className="mono">{m.hotels}</td>
                <td className="mono">{m.roomTypes}</td>
                <td><span className={`badge ${m.isActive ? 'green' : 'red'}`}>{m.isActive ? 'Active' : 'Suspended'}</span></td>
                <td className="row" style={{ gap: '0.3rem', flexWrap: 'nowrap' }}>
                  {m.latestKyc && m.latestKyc.status === 'PENDING' && <Link className="btn sm" to="/admin/kyc">Review KYC</Link>}
                  <button type="button" className={`btn sm ${m.isActive ? 'danger' : 'success'}`} onClick={() => onToggle(m, state.reload)}>{m.isActive ? 'Suspend' : 'Reactivate'}</button>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

export default function AdminUsers() {
  const { user: me } = useAuth();
  const [tab, setTab] = useState('users');
  const [toggling, setToggling] = useState(null);
  const [busy, setBusy] = useState(false);

  async function confirmToggle() {
    setBusy(true);
    try {
      const u = toggling.user;
      await adminApi.setUserStatus(u.id, !u.isActive);
      toast.success(u.isActive ? `${u.name} suspended` : `${u.name} reactivated`);
      toggling.reload();
      setToggling(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const onToggle = (user, reload) => (user.id === me.id ? toast.error('You cannot suspend your own account') : setToggling({ user, reload }));

  return (
    <div className="stack">
      <PageHeader title="Users & managers" subtitle="Every registered account, from PostgreSQL. Suspended accounts are signed out and cannot log in." />
      <Tabs active={tab} onChange={setTab} tabs={[{ id: 'users', label: <><Icon name="users" /> All users</> }, { id: 'managers', label: <><Icon name="hotel" /> Managers & KYC</> }]} />
      {tab === 'users' ? <AllUsers onToggle={onToggle} /> : <Managers onToggle={onToggle} />}
      <ConfirmDialog
        open={Boolean(toggling)}
        busy={busy}
        danger={Boolean(toggling && toggling.user.isActive)}
        title={toggling && toggling.user.isActive ? 'Suspend account?' : 'Reactivate account?'}
        confirmLabel={toggling && toggling.user.isActive ? 'Suspend' : 'Reactivate'}
        message={toggling ? (toggling.user.isActive
          ? `${toggling.user.name} (${toggling.user.email}) will be signed out and blocked from logging in. Their data is kept.`
          : `${toggling.user.name} will be able to log in again.`) : ''}
        onConfirm={confirmToggle}
        onCancel={() => setToggling(null)}
      />
    </div>
  );
}
