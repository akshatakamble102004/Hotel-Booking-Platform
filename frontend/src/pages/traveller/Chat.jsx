import { useState } from 'react';
import useApi from '../../hooks/useApi';
import { hotelApi } from '../../services/api';
import ChatWidget from '../../components/ChatWidget';

export default function Chat() {
  const hotels = useApi(() => hotelApi.list({ pageSize: 50 }), []);
  const [hotelId, setHotelId] = useState('');
  return (
    <div className="stack" style={{ maxWidth: 820 }}>
      <div className="page-hero">
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <div>
            <p className="section-label" style={{ color: 'var(--gold-300)' }}>Concierge</p>
            <h1>Hospitality assistant</h1>
            <p>Answers come from live platform data. If something is not in the system, the assistant says so.</p>
          </div>
          <select value={hotelId} onChange={(e) => setHotelId(e.target.value)} aria-label="Hotel context" style={{ width: 'auto', background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)', borderRadius: 10 }}>
            <option value="">No hotel selected</option>
            {(hotels.data ? hotels.data.items : []).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        </div>
      </div>
      <ChatWidget key={hotelId} floating={false} hotelId={hotelId ? Number(hotelId) : null} />
    </div>
  );
}
