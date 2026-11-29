import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import useApi from '../../hooks/useApi';
import { adminApi, errorMessage } from '../../services/api';
import { money, pct } from '../../utils/format';
import ChartCard, { CHART_COLORS } from '../../components/ChartCard';
import Spinner from '../../components/Spinner';
import { EmptyState, ErrorState } from '../../components/States';
import { PageHeader, StatCard, Stars } from '../../components/ui';
import Icon from '../../components/Icon';

/** Tells the administrator when registration emails (OTP) cannot be sent, and why. */
function EmailServiceNotice() {
  const state = useApi(() => adminApi.emailStatus(), []);
  if (!state.data || state.data.state === 'ok') return null;
  return (
    <div className="notice danger" role="alert">
      <b>Registration emails are not working.</b> New travellers and managers cannot receive their verification code.
      <br /><small>{state.data.detail || state.data.state}. Set <code>SMTP_USER</code>, <code>SMTP_PASS</code> (Gmail App Password) and <code>EMAIL_FROM</code> in <code>.env</code>, then restart the backend.</small>{' '}
      <button type="button" className="btn secondary sm" onClick={state.reload}>Check again</button>
    </div>
  );
}

function SystemAnalytics() {
  const state = useApi(() => adminApi.analytics(), []);
  if (state.loading && !state.data) return <Spinner label="Loading platform analytics…" />;
  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />;
  const { users, kyc, hotels, bookings, reviews, monthly, signups, topHotels } = state.data;
  return (
    <>
      <EmailServiceNotice />
      <div className="grid grid-4">
        <StatCard label="Pending KYC" value={kyc.pending} tone={kyc.pending ? 'warn' : 'good'} hint={<Link to="/admin/kyc">Review now</Link>} />
        <StatCard label="Travellers" value={users.travellers.toLocaleString()} hint={`${users.newLast30Days} new accounts in 30 days`} />
        <StatCard label="Managers" value={users.managers} hint={`${kyc.approved} approved · ${kyc.rejected} rejected KYC`} />
        <StatCard label="Suspended accounts" value={users.suspended} tone={users.suspended ? 'danger' : undefined} hint={<Link to="/admin/users">Manage users</Link>} />
        <StatCard label="Hotels listed" value={`${hotels.active}/${hotels.total}`} hint={`${hotels.units} room units`} />
        <StatCard label="Bookings" value={bookings.total.toLocaleString()} hint={`${bookings.upcoming} upcoming · ${bookings.madeOnPlatform} made in the app`} />
        <StatCard label="Revenue (12 months)" value={money(bookings.revenueLast12Months)} hint={`cancellation rate ${pct(bookings.cancellationRate)}`} />
        <StatCard label="Flagged reviews" value={reviews.flagged} tone={reviews.flagged ? 'danger' : 'good'} hint={`of ${reviews.total} reviews`} />
      </div>
      <div className="grid grid-2">
        <ChartCard title="Platform bookings & revenue" subtitle="By check-in month, all hotels">
          <ResponsiveContainer><ComposedChart data={monthly}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" fontSize={11} /><YAxis yAxisId="l" fontSize={11} /><YAxis yAxisId="r" orientation="right" fontSize={11} tickFormatter={(v) => `${Math.round(v / 100000)}L`} /><Tooltip /><Legend />
            <Bar yAxisId="l" dataKey="bookings" name="Bookings" fill={CHART_COLORS.primary} /><Bar yAxisId="l" dataKey="cancellations" name="Cancellations" fill={CHART_COLORS.red} />
            <Line yAxisId="r" dataKey="revenue" name="Revenue" stroke={CHART_COLORS.accent} strokeWidth={2} dot={false} />
          </ComposedChart></ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Top hotels by revenue (12 months)">
          <ResponsiveContainer><BarChart data={topHotels} layout="vertical" margin={{ left: 40 }}><CartesianGrid strokeDasharray="3 3" /><XAxis type="number" fontSize={11} tickFormatter={(v) => `${Math.round(v / 100000)}L`} /><YAxis type="category" dataKey="name" width={150} fontSize={11} /><Tooltip formatter={(v) => money(v)} />
            <Bar dataKey="revenue" name="Revenue" fill={CHART_COLORS.green} />
          </BarChart></ResponsiveContainer>
        </ChartCard>
      </div>
      {signups.length > 0 && (
        <ChartCard title="New registrations" subtitle="Accounts created per month" height={220}>
          <ResponsiveContainer><BarChart data={signups}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" fontSize={11} /><YAxis allowDecimals={false} fontSize={11} /><Tooltip /><Legend />
            <Bar dataKey="travellers" name="Travellers" fill={CHART_COLORS.primary} /><Bar dataKey="managers" name="Managers" fill={CHART_COLORS.accent} />
          </BarChart></ResponsiveContainer>
        </ChartCard>
      )}
    </>
  );
}

export default function AdminDashboard() {
  const flagged = useApi(() => adminApi.flaggedReviews(), []);
  const [busy, setBusy] = useState(null);

  async function moderate(id, status) {
    setBusy(id);
    try {
      await adminApi.moderate(id, status);
      toast.success(status === 'APPROVED' ? 'Review kept as genuine' : 'Review hidden from guests');
      flagged.reload();
    } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(null); }
  }

  return (
    <div className="stack">
      <PageHeader title="Administrator dashboard" subtitle="System-wide figures computed live from PostgreSQL." />
      <SystemAnalytics />
      <div className="card">
        <div className="card-header"><h3><Icon name="flag" /> Reviews flagged for rating-text inconsistency</h3><small>Flagged reviews stay visible until you decide; nothing is deleted automatically.</small></div>
        {flagged.loading && !flagged.data && <Spinner />}
        {flagged.error && <ErrorState message={flagged.error} onRetry={flagged.reload} />}
        {flagged.data && (flagged.data.length === 0 ? <EmptyState icon={<Icon name="success" />} title="No reviews awaiting moderation" /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Hotel</th><th>Rating</th><th>Text sentiment</th><th>Score</th><th>Review</th><th /></tr></thead>
              <tbody>{flagged.data.map((r) => (
                <tr key={r.id}>
                  <td>{r.hotel.name}</td><td><Stars value={r.rating} /></td><td><span className="badge red">{r.sentiment}</span></td>
                  <td className="mono">{Number(r.inconsistencyScore).toFixed(2)}</td><td style={{ maxWidth: 380 }}><small>{r.text}</small></td>
                  <td className="row" style={{ gap: '0.35rem', flexWrap: 'nowrap' }}>
                    <button type="button" className="btn secondary sm" disabled={busy === r.id} onClick={() => moderate(r.id, 'APPROVED')}>Keep</button>
                    <button type="button" className="btn danger sm" disabled={busy === r.id} onClick={() => moderate(r.id, 'HIDDEN')}>Hide</button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ))}
      </div>
    </div>
  );
}
