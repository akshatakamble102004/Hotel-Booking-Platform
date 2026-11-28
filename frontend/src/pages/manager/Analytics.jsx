import { useState } from 'react';
import toast from 'react-hot-toast';
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import useApi from '../../hooks/useApi';
import { errorMessage, managerApi } from '../../services/api';
import { money, pct } from '../../utils/format';
import ChartCard, { CHART_COLORS } from '../../components/ChartCard';
import Spinner from '../../components/Spinner';
import { ManagerError as ErrorState, MlUnavailable } from '../../components/States';
import { Field, PageHeader, StatCard, Tabs } from '../../components/ui';
import { HotelFilter } from './Dashboard';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function MetricsTable({ models, columns, selected }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Model</th>{columns.map(([k, l]) => <th key={k}>{l}</th>)}</tr></thead>
        <tbody>
          {Object.entries(models).map(([name, m]) => (
            <tr key={name} style={name === selected ? { background: 'var(--green-50)' } : undefined}>
              <td>{name.replace(/_/g, ' ')} {name === selected && <span className="badge green">selected</span>}</td>
              {columns.map(([k]) => <td key={k} className="mono">{m[k] != null ? m[k] : '—'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CancellationTab({ hotelId }) {
  const state = useApi(() => managerApi.cancellation({ hotelId: hotelId || undefined }), [hotelId]);
  const [form, setForm] = useState({ hotel: 'City Hotel', lead_time: 60, adr: 100, adults: 2, stays_in_weekend_nights: 1, stays_in_week_nights: 2, market_segment: 'Online TA', deposit_type: 'No Deposit', total_of_special_requests: 0, previous_cancellations: 0, arrival_date_month: 'August' });
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k, num) => (e) => setForm({ ...form, [k]: num ? Number(e.target.value) : e.target.value });

  async function predict(e) {
    e.preventDefault();
    setBusy(true);
    try { setResult(await managerApi.predictCancellation(form)); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
  }

  if (state.loading && !state.data) return <Spinner />;
  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />;
  const d = state.data;
  return (
    <div className="stack">
      <div className="grid grid-3">
        <StatCard label="Cancellation rate (24 months)" value={pct(d.summary.rate)} tone="warn" hint={`${d.summary.cancelled} of ${d.summary.total} bookings`} />
        <StatCard label="Upcoming bookings scored" value={d.upcomingRisk.available ? d.upcomingRisk.data.items.length : '—'} />
        <StatCard label="High-risk upcoming" value={d.upcomingRisk.available ? d.upcomingRisk.data.items.filter((i) => i.risk === 'HIGH').length : '—'} tone="danger" />
      </div>
      <div className="grid grid-2">
        <ChartCard title="Monthly cancellation trend">
          <ResponsiveContainer><ComposedChart data={d.monthly.map((m) => ({ ...m, rate: Math.round(m.rate * 1000) / 10 }))}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" fontSize={11} /><YAxis yAxisId="l" fontSize={11} /><YAxis yAxisId="r" orientation="right" unit="%" fontSize={11} /><Tooltip /><Legend />
            <Bar yAxisId="l" dataKey="total" name="Bookings" fill={CHART_COLORS.grey} /><Line yAxisId="r" dataKey="rate" name="Cancellation %" stroke={CHART_COLORS.red} strokeWidth={2} dot={false} />
          </ComposedChart></ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Booking channel comparison">
          <ResponsiveContainer><BarChart data={d.channels.map((c) => ({ ...c, rate: Math.round(c.rate * 1000) / 10 }))}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="channel" fontSize={11} /><YAxis unit="%" fontSize={11} /><Tooltip /><Bar dataKey="rate" name="Cancellation %" fill={CHART_COLORS.accent} /></BarChart></ResponsiveContainer>
        </ChartCard>
      </div>
      <div className="card">
        <div className="card-header"><h3>🔮 Upcoming bookings: cancellation risk</h3>{d.upcomingRisk.available && <small>model: {d.upcomingRisk.data.model}</small>}</div>
        {!d.upcomingRisk.available ? <MlUnavailable message={d.upcomingRisk.message} /> : (
          <div className="table-wrap" style={{ maxHeight: 360, overflowY: 'auto' }}>
            <table>
              <thead><tr><th>#</th><th>Hotel</th><th>Room</th><th>Guest</th><th>Check-in</th><th>Channel</th><th>Probability</th><th>Risk</th></tr></thead>
              <tbody>{d.upcomingRisk.data.items.map((b) => (
                <tr key={b.id}><td className="mono">{b.id}</td><td>{b.hotel}</td><td>{b.roomType}</td><td>{b.guest}</td><td>{b.checkIn}</td><td>{b.channel}</td><td className="mono">{pct(b.probability, 0)}</td><td className={`risk-${b.risk}`}>{b.risk}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
      <form className="card" onSubmit={predict}>
        <h3>🧮 Predict a booking's cancellation probability</h3>
        <small>Inputs use the Hotel Booking Demand (D1) schema the model was trained on; ADR in EUR.</small>
        <div className="grid grid-4" style={{ marginTop: '0.75rem' }}>
          <Field label="Hotel type"><select value={form.hotel} onChange={set('hotel')}><option>City Hotel</option><option>Resort Hotel</option></select></Field>
          <Field label="Lead time (days)"><input type="number" min="0" max="800" value={form.lead_time} onChange={set('lead_time', true)} /></Field>
          <Field label="ADR (EUR)"><input type="number" min="0" value={form.adr} onChange={set('adr', true)} /></Field>
          <Field label="Adults"><input type="number" min="1" max="20" value={form.adults} onChange={set('adults', true)} /></Field>
          <Field label="Weekend nights"><input type="number" min="0" value={form.stays_in_weekend_nights} onChange={set('stays_in_weekend_nights', true)} /></Field>
          <Field label="Week nights"><input type="number" min="0" value={form.stays_in_week_nights} onChange={set('stays_in_week_nights', true)} /></Field>
          <Field label="Arrival month"><select value={form.arrival_date_month} onChange={set('arrival_date_month')}>{MONTHS.map((m) => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Market segment"><select value={form.market_segment} onChange={set('market_segment')}>{['Online TA', 'Offline TA/TO', 'Direct', 'Corporate', 'Groups'].map((m) => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Deposit"><select value={form.deposit_type} onChange={set('deposit_type')}>{['No Deposit', 'Non Refund', 'Refundable'].map((m) => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Special requests"><input type="number" min="0" max="5" value={form.total_of_special_requests} onChange={set('total_of_special_requests', true)} /></Field>
          <Field label="Previous cancellations"><input type="number" min="0" value={form.previous_cancellations} onChange={set('previous_cancellations', true)} /></Field>
          <div className="field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="btn" disabled={busy}>{busy ? 'Predicting…' : 'Predict'}</button></div>
        </div>
        {result && (
          <div className="notice" style={{ marginTop: '0.75rem', fontSize: '1rem' }}>
            Cancellation probability: <b>{pct(result.probability, 0)}</b> · Risk: <span className={`risk-${result.risk}`}>{result.risk}</span> <small>({result.model}, {result.modelVersion})</small>
          </div>
        )}
      </form>
    </div>
  );
}

function AdrTab({ hotelId }) {
  const state = useApi(() => managerApi.adr({ hotelId: hotelId || undefined }), [hotelId]);
  const [form, setForm] = useState({ hotel: 'City Hotel', arrival_date_month: 'August', adults: 2, children: 0, stays_in_weekend_nights: 1, stays_in_week_nights: 2, reserved_room_type: 'A', market_segment: 'Online TA', lead_time: 30 });
  const [result, setResult] = useState(null);
  const set = (k, num) => (e) => setForm({ ...form, [k]: num ? Number(e.target.value) : e.target.value });

  async function predict(e) {
    e.preventDefault();
    try { setResult(await managerApi.predictAdr(form)); } catch (err) { toast.error(errorMessage(err)); }
  }

  if (state.loading && !state.data) return <Spinner />;
  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />;
  const d = state.data;
  const series = [...d.monthly.map((m) => ({ month: m.month, adr: m.adr })), ...(d.forecast.available ? d.forecast.data.items.map((f) => ({ month: f.month, predicted: f.predictedAdr })) : [])];
  return (
    <div className="stack">
      <div className="grid grid-4">
        <StatCard label="Current ADR (30 days)" value={money(d.currentAdr)} />
        {d.forecast.available ? d.forecast.data.items.map((f) => <StatCard key={f.month} label={`Predicted ADR ${f.month}`} value={money(f.predictedAdr)} hint={`seasonal index ${f.seasonalIndex}`} />) : <div className="span-2"><MlUnavailable message={d.forecast.message} /></div>}
      </div>
      <ChartCard title="Monthly ADR: history and prediction" subtitle={d.forecast.available ? d.forecast.data.method : undefined} height={300}>
        <ResponsiveContainer><LineChart data={series}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" fontSize={11} /><YAxis fontSize={11} /><Tooltip formatter={(v) => money(v)} /><Legend />
          <Line dataKey="adr" name="Historical ADR" stroke={CHART_COLORS.primary} strokeWidth={2} /><Line dataKey="predicted" name="Predicted ADR" stroke={CHART_COLORS.accent} strokeDasharray="6 4" strokeWidth={2} />
        </LineChart></ResponsiveContainer>
      </ChartCard>
      <form className="card" onSubmit={predict}>
        <h3>🧮 Predict ADR for a booking profile</h3>
        <small>Model trained on D1 (Portugal hotels, EUR).</small>
        <div className="grid grid-4" style={{ marginTop: '0.75rem' }}>
          <Field label="Hotel type"><select value={form.hotel} onChange={set('hotel')}><option>City Hotel</option><option>Resort Hotel</option></select></Field>
          <Field label="Arrival month"><select value={form.arrival_date_month} onChange={set('arrival_date_month')}>{MONTHS.map((m) => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Adults"><input type="number" min="1" max="20" value={form.adults} onChange={set('adults', true)} /></Field>
          <Field label="Children"><input type="number" min="0" max="10" value={form.children} onChange={set('children', true)} /></Field>
          <Field label="Room type (D1 code)"><select value={form.reserved_room_type} onChange={set('reserved_room_type')}>{['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((m) => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Market segment"><select value={form.market_segment} onChange={set('market_segment')}>{['Online TA', 'Offline TA/TO', 'Direct', 'Corporate', 'Groups'].map((m) => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Lead time"><input type="number" min="0" value={form.lead_time} onChange={set('lead_time', true)} /></Field>
          <div className="field" style={{ justifyContent: 'flex-end' }}><button type="submit" className="btn">Predict ADR</button></div>
        </div>
        {result && <div className="notice" style={{ marginTop: '0.75rem', fontSize: '1rem' }}>Predicted ADR: <b>€{result.adr}</b> per night <small>({result.model})</small></div>}
      </form>
    </div>
  );
}

function DemandTab({ hotelId }) {
  const state = useApi(() => managerApi.demand({ hotelId: hotelId || undefined }), [hotelId]);
  if (state.loading && !state.data) return <Spinner />;
  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />;
  const d = state.data;
  const series = [...d.history.map((h) => ({ week: h.week_start, actual: h.arrivals })), ...(d.forecast.available ? d.forecast.data.forecast.map((f) => ({ week: f.week_start, forecast: f.predicted })) : [])];
  const next = d.forecast.available ? d.forecast.data.forecast : [];
  return (
    <div className="stack">
      <div className="grid grid-3">
        <StatCard label="Avg weekly arrivals (last 12 weeks)" value={Math.round(d.history.slice(-12).reduce((s, h) => s + h.arrivals, 0) / Math.max(1, Math.min(12, d.history.length)))} />
        <StatCard label="Predicted arrivals (next 4 weeks)" value={next.length ? Math.round(next.slice(0, 4).reduce((s, f) => s + f.predicted, 0)) : '—'} />
        <StatCard label="Predicted arrivals (next 12 weeks)" value={next.length ? Math.round(next.reduce((s, f) => s + f.predicted, 0)) : '—'} />
      </div>
      {!d.forecast.available && <MlUnavailable message={d.forecast.message} />}
      <ChartCard title="Weekly arrivals: historical vs predicted" subtitle={d.forecast.available ? d.forecast.data.method : undefined} height={320}>
        <ResponsiveContainer><LineChart data={series}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="week" fontSize={11} minTickGap={30} /><YAxis fontSize={11} /><Tooltip /><Legend />
          <Line dataKey="actual" name="Historical arrivals" stroke={CHART_COLORS.primary} dot={false} strokeWidth={2} /><Line dataKey="forecast" name="Forecast" stroke={CHART_COLORS.accent} strokeWidth={2} strokeDasharray="6 4" />
        </LineChart></ResponsiveContainer>
      </ChartCard>
    </div>
  );
}

function ModelsTab() {
  const state = useApi(() => managerApi.models(), []);
  if (state.loading && !state.data) return <Spinner />;
  if (state.error) return <MlUnavailable message={state.error} />;
  const m = state.data;
  return (
    <div className="stack">
      <div className="notice">These are the <b>actual metrics from local training</b>. Paper values are shown only as reference benchmarks.</div>
      {m.cancellation && (
        <div className="card"><h3>Cancellation · {m.cancellation.data_source}</h3><small>{m.cancellation.split} · test rows {m.cancellation.test_rows}</small>
          <MetricsTable models={m.cancellation.models} selected={m.cancellation.selected_model} columns={[['accuracy', 'Accuracy'], ['precision', 'Precision'], ['recall', 'Recall'], ['f1', 'F1'], ['roc_auc', 'ROC-AUC']]} />
          <small>Paper reference: RF ROC-AUC ≈ {m.cancellation.paper_reference.random_forest_roc_auc}, XGBoost F1 ≈ {m.cancellation.paper_reference.xgboost_f1}</small></div>
      )}
      {m.adr && (
        <div className="card"><h3>ADR (EUR) · {m.adr.data_source}</h3>
          <MetricsTable models={m.adr.models} selected={m.adr.selected_model} columns={[['mae', 'MAE'], ['rmse', 'RMSE'], ['r2', 'R²']]} />
          <small>Paper reference: RF MAE ≈ €{m.adr.paper_reference.random_forest_mae_eur}</small></div>
      )}
      {m.demand && Object.entries(m.demand.models).map(([hotel, models]) => (
        <div key={hotel} className="card"><h3>Weekly demand · {hotel}</h3><small>{m.demand.split}</small>
          <MetricsTable models={models} selected="gradient_boosting" columns={[['mae', 'MAE'], ['mape_pct', 'MAPE %']]} />
          {hotel === 'City Hotel' && <small>Paper reference: Gradient Boosting MAPE ≈ {m.demand.paper_reference.city_hotel_gradient_boosting_mape_pct}%</small>}</div>
      ))}
      {m.reviews && (
        <div className="card"><h3>Review sentiment · {m.reviews.data_source}</h3>
          {m.reviews.data_source_note && <div className="notice warn">{m.reviews.data_source_note}</div>}
          <MetricsTable models={m.reviews.models} selected={m.reviews.selected_model} columns={[['macro_f1', 'Macro-F1'], ['accuracy', 'Accuracy'], ['macro_auc_ovr', 'AUC (OvR)'], ['inconsistency_auc', 'Inconsistency AUC']]} />
          <small>Paper reference: macro-F1 ≈ {m.reviews.paper_reference.macro_f1}, inconsistency AUC ≈ {m.reviews.paper_reference.inconsistency_auc}</small></div>
      )}
      {m.pricing && (
        <div className="card"><h3>Q-learning dynamic pricing</h3>
          <p>Simulated revenue vs fixed 1.0x pricing: <b>{m.pricing.evaluation.revenue_uplift_vs_fixed_pct > 0 ? '+' : ''}{m.pricing.evaluation.revenue_uplift_vs_fixed_pct}%</b> (by demand: {Object.entries(m.pricing.evaluation.uplift_by_demand_pct).map(([k, v]) => `${k} ${v}%`).join(', ')}).</p>
          <small>Simulator calibrated on D1; elasticities are assumptions ({JSON.stringify(m.pricing.assumptions.elasticity)}). Paper reference: ≈ +{m.pricing.paper_reference.revenue_uplift_vs_fixed_pct}%.</small></div>
      )}
      {m.growth && (
        <div className="card"><h3>Neighbourhood growth · {m.growth.data_source}</h3><small>{m.growth.split}</small>
          <MetricsTable models={m.growth.models} selected="gradient_boosting" columns={[['mae_log_growth', 'MAE (log growth)'], ['mae_reviews', 'MAE (reviews)'], ['direction_accuracy', 'Direction acc.']]} /></div>
      )}
    </div>
  );
}

export default function Analytics() {
  const [tab, setTab] = useState('cancellation');
  const [hotelId, setHotelId] = useState('');
  return (
    <div className="stack">
      <PageHeader title="Analytics" subtitle="Platform booking data + ML models trained offline on the research datasets." actions={tab !== 'models' && <HotelFilter value={hotelId} onChange={setHotelId} />} />
      <Tabs active={tab} onChange={setTab} tabs={[{ id: 'cancellation', label: '❌ Cancellation' }, { id: 'adr', label: '💶 ADR' }, { id: 'demand', label: '📅 Demand forecast' }, { id: 'models', label: '🧪 Model evaluation' }]} />
      {tab === 'cancellation' && <CancellationTab hotelId={hotelId} />}
      {tab === 'adr' && <AdrTab hotelId={hotelId} />}
      {tab === 'demand' && <DemandTab hotelId={hotelId} />}
      {tab === 'models' && <ModelsTab />}
    </div>
  );
}
