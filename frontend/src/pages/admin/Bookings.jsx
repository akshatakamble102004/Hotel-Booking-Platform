import { useState } from 'react';
import useApi from '../../hooks/useApi';
import { adminApi } from '../../services/api';
import BookingTable from '../../components/BookingTable';
import { PageHeader } from '../../components/ui';

/** Platform-wide booking monitoring (read-only for administrators). */
export default function AdminBookings() {
  const hotels = useApi(() => adminApi.hotels({ pageSize: 100 }), []);
  const [includeDemo, setIncludeDemo] = useState(true);
  return (
    <div className="stack">
      <PageHeader
        title="Booking monitoring"
        subtitle="Every reservation on the platform, from PostgreSQL."
        actions={(
          <label className="checkbox"><input type="checkbox" checked={includeDemo} onChange={(e) => setIncludeDemo(e.target.checked)} /> Include seeded demo bookings</label>
        )}
      />
      <BookingTable
        load={(params) => adminApi.bookings(params)}
        extraFilters={{ includeDemo: includeDemo ? undefined : 'false' }}
        hotelFilter={(value, onChange) => (
          <select style={{ width: 'auto' }} value={value} onChange={onChange} aria-label="Hotel">
            <option value="">All hotels</option>
            {(hotels.data ? hotels.data.items : []).map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </select>
        )}
      />
    </div>
  );
}
