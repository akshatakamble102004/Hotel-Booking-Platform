import { useMemo } from 'react';
import { MapContainer, Marker, TileLayer, useMapEvents } from 'react-leaflet';
import L from 'leaflet';

const INDIA = [20.5937, 78.9629];

// A plain styled pin (no image files), so it renders the same in every build.
const pinIcon = L.divIcon({
  className: 'location-pin',
  html: '<span></span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

function ClickToPlace({ onPick }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

/**
 * Lets a manager place a hotel by clicking the map or dragging the pin. The coordinates are
 * stored by the form; the manager never types numbers.
 */
export default function LocationPicker({ latitude, longitude, onChange, error }) {
  const hasPin = latitude !== '' && latitude != null && longitude !== '' && longitude != null;
  const center = useMemo(() => (hasPin ? [Number(latitude), Number(longitude)] : INDIA), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="stack" style={{ gap: '0.45rem' }}>
      <div className="location-map">
        <MapContainer center={center} zoom={hasPin ? 15 : 5} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
          <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <ClickToPlace onPick={(lat, lng) => onChange(lat, lng)} />
          {hasPin && (
            <Marker
              position={[Number(latitude), Number(longitude)]}
              icon={pinIcon}
              draggable
              eventHandlers={{ dragend: (e) => { const p = e.target.getLatLng(); onChange(p.lat, p.lng); } }}
            />
          )}
        </MapContainer>
      </div>
      <small className={error ? 'error' : 'muted'}>
        {error || (hasPin
          ? 'Drag the pin or click the map to adjust the hotel’s exact position.'
          : 'Click the map where the hotel is. You can drag the pin afterwards to adjust it.')}
      </small>
    </div>
  );
}
