import { useState } from 'react';
import useApi from '../../hooks/useApi';
import { hotelApi } from '../../services/api';
import ChatWidget from '../../components/ChatWidget';
import { PageHeader } from '../../components/ui';

export default function Chat() {
  const hotels = useApi(() => hotelApi.list({ pageSize: 50 }), []);
  const [hotelId, setHotelId] = useState('');
  return (
    <div className="stack" style={{ maxWidth: 820 }}>
      <PageHeader title="Hospitality assistant" subtitle="Answers come from live platform data. If something is not in the system, the assistant says so." actions={(
        <select value={hotelId} onChange={(e) => setHotelId(e.target.value)} aria-label="Hotel context" style={{ width: 'auto' }}>
          <option value="">No hotel selected</option>
          {(hotels.data ? hotels.data.items : []).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
      )} />
      <ChatWidget key={hotelId} floating={false} hotelId={hotelId ? Number(hotelId) : null} />
    </div>
  );
}
