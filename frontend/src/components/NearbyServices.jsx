import { useState } from 'react';
import useApi from '../hooks/useApi';
import { hotelApi } from '../services/api';
import { POI_CATEGORIES } from '../utils/format';
import MapView, { MAP_COLORS } from './MapView';
import Spinner from './Spinner';
import { DemoBadge, EmptyState, ErrorState } from './States';
import Icon from './Icon';

export default function NearbyServices({ hotelId, compact = false }) {
  const [category, setCategory] = useState('all');
  const [radius, setRadius] = useState(1);
  const state = useApi(() => hotelApi.nearby(hotelId, { category, radius }), [hotelId, category, radius]);
  const data = state.data;

  return (
    <div className="card">
      <div className="card-header">
        <h3><Icon name="location" /> Nearby services</h3>
        <div className="row" style={{ gap: '0.5rem' }}>
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category" style={{ width: 'auto' }}>
            {Object.entries(POI_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select value={radius} onChange={(e) => setRadius(Number(e.target.value))} aria-label="Radius" style={{ width: 'auto' }}>
            {[0.5, 1, 2, 3, 5].map((r) => <option key={r} value={r}>{r} km</option>)}
          </select>
        </div>
      </div>
      {state.loading && !data && <Spinner label="Finding places…" />}
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {data && (
        <div className={compact ? 'stack' : 'grid grid-2'}>
          <MapView
            center={[data.hotel.latitude, data.hotel.longitude]}
            radiusKm={radius}
            height={compact ? 260 : 360}
            markers={[
              { key: 'hotel', lat: data.hotel.latitude, lng: data.hotel.longitude, title: data.hotel.name, category: 'hotel' },
              ...data.items.map((p) => ({ key: p.id, lat: p.latitude, lng: p.longitude, title: p.name, subtitle: `${POI_CATEGORIES[p.category]} · ${(p.distanceKm * 1000).toFixed(0)} m`, category: p.category })),
            ]}
          />
          <div style={{ maxHeight: compact ? 220 : 360, overflowY: 'auto' }}>
            <div className="row between" style={{ marginBottom: '0.5rem' }}>
              <small>{data.items.length} place{data.items.length === 1 ? '' : 's'} within {radius} km</small>
              {data.items.some((p) => p.source === 'demo') ? <DemoBadge title="Seeded demo places. Enable ENABLE_EXTERNAL_APIS for live OpenStreetMap data." /> : <span className="badge teal">OpenStreetMap</span>}
            </div>
            {data.items.length === 0 ? <EmptyState icon={<Icon name="noResults" />} title="Nothing found">Try a larger radius or another category.</EmptyState> : (
              <table>
                <tbody>
                  {data.items.map((p) => (
                    <tr key={p.id}>
                      <td><span style={{ color: MAP_COLORS[p.category] }}>●</span> {p.name}</td>
                      <td><small>{POI_CATEGORIES[p.category]}</small></td>
                      <td className="mono" style={{ textAlign: 'right' }}>{p.distanceKm < 1 ? `${Math.round(p.distanceKm * 1000)} m` : `${p.distanceKm.toFixed(2)} km`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
