import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import useApi from '../../hooks/useApi';
import { managerApi } from '../../services/api';
import ChartCard, { CHART_COLORS } from '../../components/ChartCard';
import Spinner from '../../components/Spinner';
import { EmptyState, ErrorState } from '../../components/States';
import { PageHeader } from '../../components/ui';
import Icon from '../../components/Icon';

const TONE = { High: 'green', Medium: 'amber', Low: 'red' };

export default function Growth() {
  const state = useApi(() => managerApi.growth(), []);
  if (state.loading && !state.data) return <Spinner />;
  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />;
  const { period, items } = state.data;
  if (!items.length) return <EmptyState icon={<Icon name="map" />} title="No growth forecasts yet">Start the ML service and run <code>npm run jobs:refresh</code> in the backend.</EmptyState>;
  const top = items.slice(0, 15).map((r) => ({ name: r.neighbourhood, growth: Math.round(r.predictedGrowth * 1000) / 10, label: r.growthLabel }));

  return (
    <div className="stack">
      <PageHeader title="Neighbourhood growth" subtitle={`Gradient Boosting forecast of next-quarter demand (${period}) by neighbourhood.`} />
      <div className="notice warn">
        Source: {items[0].dataSource}. Inside Airbnb listings are a <b>proxy</b> for hotel demand (private accommodation, not hotels); review activity is used as the demand signal. Model {items[0].modelVersion}.
      </div>
      <ChartCard title="Top neighbourhoods by predicted growth" height={340}>
        <ResponsiveContainer><BarChart data={top} layout="vertical" margin={{ left: 30 }}><CartesianGrid strokeDasharray="3 3" /><XAxis type="number" unit="%" fontSize={11} /><YAxis type="category" dataKey="name" width={140} fontSize={11} /><Tooltip formatter={(v) => `${v}%`} />
          <Bar dataKey="growth" name="Predicted growth">{top.map((t) => <Cell key={t.name} fill={t.label === 'High' ? CHART_COLORS.green : t.label === 'Medium' ? CHART_COLORS.accent : CHART_COLORS.red} />)}</Bar>
        </BarChart></ResponsiveContainer>
      </ChartCard>
      <div className="card table-wrap">
        <table>
          <thead><tr><th>Rank</th><th>Neighbourhood</th><th>Active listings</th><th>Avg price (THB)</th><th>Reviews this quarter</th><th>Predicted reviews</th><th>Growth</th><th>Score</th><th>Recommendation</th></tr></thead>
          <tbody>
            {items.map((r) => (
              <tr key={r.id}>
                <td className="mono">{r.rank}</td><td><b>{r.neighbourhood}</b></td><td className="mono">{r.activeListings}</td>
                <td className="mono">{Math.round(r.averagePrice).toLocaleString()}</td><td className="mono">{Math.round(r.currentReviews)}</td>
                <td className="mono">{Math.round(r.predictedReviews)}</td>
                <td className="mono" style={{ color: r.predictedGrowth >= 0 ? 'var(--green)' : 'var(--red)' }}>{r.predictedGrowth >= 0 ? '+' : ''}{(r.predictedGrowth * 100).toFixed(1)}%</td>
                <td><span className={`badge ${TONE[r.growthLabel]}`}>{r.growthLabel}</span></td>
                <td><small>{r.recommendation}</small></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
