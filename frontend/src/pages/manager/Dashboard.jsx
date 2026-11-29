import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import useApi from '../../hooks/useApi';
import { managerApi } from '../../services/api';
import { money, pct } from '../../utils/format';
import ChartCard, { CHART_COLORS } from '../../components/ChartCard';
import Spinner from '../../components/Spinner';
import { ManagerError as ErrorState, MlUnavailable } from '../../components/States';
import { PageHeader, StatCard } from '../../components/ui';
import Icon from '../../components/Icon';

export function HotelFilter({ value, onChange }) {
  const hotels = useApi(() => managerApi.hotels.list(), []);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Hotel" style={{ width: 'auto' }}>
      <option value="">All my hotels</option>
      {(hotels.data || []).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
    </select>
  );
}

export default function ManagerDashboard() {
  const [hotelId, setHotelId] = useState('');
  const state = useApi(() => managerApi.overview({ hotelId: hotelId || undefined }), [hotelId]);

  return (
    <div className="stack">
      <PageHeader title="Manager dashboard" subtitle="Portfolio KPIs from platform bookings, plus ML demand forecast." actions={<HotelFilter value={hotelId} onChange={setHotelId} />} />
      {state.loading && !state.data && <Spinner label="Crunching your numbers…" />}
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {state.data && (() => {
        const { kpis, monthly, roomOccupancy, inventoryAlerts, demandForecast } = state.data;
        const demandSeries = demandForecast.available
          ? [...demandForecast.data.history.slice(-16).map((h) => ({ week: h.week_start, actual: h.arrivals })), ...demandForecast.data.forecast.map((f) => ({ week: f.week_start, forecast: f.predicted }))]
          : [];
        return (
          <>
            <div className="grid grid-4">
              <StatCard label="Hotels" value={kpis.totalHotels} hint={`${kpis.totalRoomTypes} room types`} />
              <StatCard label="Room units" value={kpis.totalRoomUnits} />
              <StatCard label="Occupancy (next 30 days)" value={pct(kpis.occupancyNext30Days)} tone={kpis.occupancyNext30Days > 0.7 ? 'good' : undefined} />
              <StatCard label="Bookings (12 months)" value={kpis.bookingsLast12Months.toLocaleString()} />
              <StatCard label="Cancellation rate" value={pct(kpis.cancellationRate)} tone={kpis.cancellationRate > 0.3 ? 'danger' : 'warn'} hint="last 12 months" />
              <StatCard label="ADR (90 days)" value={money(kpis.adrLast90Days)} hint="average daily rate" />
              <StatCard label="Predicted arrivals" value={kpis.predictedArrivalsNext4Weeks ?? '—'} hint="next 4 weeks (ML)" />
              <StatCard label="Inventory alerts" value={kpis.inventoryAlerts} tone={kpis.inventoryAlerts ? 'danger' : 'good'} hint={<Link to="/manager/inventory">view</Link>} />
            </div>
            <div className="grid grid-2">
              <ChartCard title="Monthly bookings & cancellations" subtitle="By check-in month">
                <ResponsiveContainer><BarChart data={monthly}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" fontSize={11} /><YAxis fontSize={11} /><Tooltip /><Legend />
                  <Bar dataKey="bookings" name="Bookings" fill={CHART_COLORS.primary} /><Bar dataKey="cancellations" name="Cancellations" fill={CHART_COLORS.red} />
                </BarChart></ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Revenue & ADR trend">
                <ResponsiveContainer><ComposedChart data={monthly}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" fontSize={11} /><YAxis yAxisId="l" fontSize={11} tickFormatter={(v) => `${Math.round(v / 1000)}k`} /><YAxis yAxisId="r" orientation="right" fontSize={11} /><Tooltip formatter={(v) => money(v)} /><Legend />
                  <Bar yAxisId="l" dataKey="revenue" name="Revenue" fill={CHART_COLORS.accent} /><Line yAxisId="r" dataKey="adr" name="ADR" stroke={CHART_COLORS.primary} strokeWidth={2} dot={false} />
                </ComposedChart></ResponsiveContainer>
              </ChartCard>
              <ChartCard title="Demand forecast" subtitle="Weekly arrivals: recent history and Gradient Boosting forecast">
                {demandForecast.available ? (
                  <ResponsiveContainer><LineChart data={demandSeries}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="week" fontSize={11} /><YAxis fontSize={11} /><Tooltip /><Legend />
                    <Line dataKey="actual" name="Actual" stroke={CHART_COLORS.primary} strokeWidth={2} dot={false} /><Line dataKey="forecast" name="Forecast" stroke={CHART_COLORS.accent} strokeDasharray="6 4" strokeWidth={2} />
                  </LineChart></ResponsiveContainer>
                ) : <MlUnavailable message={demandForecast.message} />}
              </ChartCard>
              <ChartCard title="Room occupancy (next 30 days)">
                <ResponsiveContainer><BarChart data={roomOccupancy.map((r) => ({ name: `${r.hotel.split(' ')[0]} · ${r.room_type}`, occupancy: Math.round(r.occupancy * 100) }))} layout="vertical" margin={{ left: 40 }}>
                  <CartesianGrid strokeDasharray="3 3" /><XAxis type="number" domain={[0, 100]} unit="%" fontSize={11} /><YAxis type="category" dataKey="name" width={130} fontSize={11} /><Tooltip formatter={(v) => `${v}%`} />
                  <Bar dataKey="occupancy" fill={CHART_COLORS.green} />
                </BarChart></ResponsiveContainer>
              </ChartCard>
            </div>
            {inventoryAlerts.messages.length > 0 && (
              <div className="card">
                <h3><Icon name="warning" /> Inventory alerts</h3>
                <div className="chips">{inventoryAlerts.messages.map((m) => <span key={m.id} className={`badge ${m.text.startsWith('Expired') ? 'red' : 'amber'}`}>{m.scope === 'RESTAURANT' ? <Icon name="restaurant" /> : <Icon name="inventory" />} {m.text}</span>)}</div>
              </div>
            )}
          </>
        );
      })()}
    </div>
  );
}
