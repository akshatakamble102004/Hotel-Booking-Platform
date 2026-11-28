import { CircleMarker, MapContainer, Popup, TileLayer, Circle } from 'react-leaflet';

const COLORS = {
  hotel: '#0f5c63', restaurant: '#c8873a', cafe: '#8d6e63', hospital: '#c2413b', pharmacy: '#d1495b', shopping: '#7b4fa0',
  atm: '#3b6fb6', attraction: '#e0a100', transport: '#2b2d42', park: '#2f8a4c',
};

/** OpenStreetMap map. Circle markers avoid bundler issues with Leaflet's default icon images. */
export default function MapView({ center, markers = [], radiusKm, height = 360 }) {
  if (!center) return null;
  return (
    <div className="map" style={{ height }}>
      <MapContainer center={center} zoom={radiusKm && radiusKm > 2 ? 13 : 15} style={{ height: '100%', width: '100%' }} scrollWheelZoom={false}>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {radiusKm && <Circle center={center} radius={radiusKm * 1000} pathOptions={{ color: '#0f5c63', weight: 1, fillOpacity: 0.04 }} />}
        {markers.map((m) => (
          <CircleMarker
            key={m.key}
            center={[m.lat, m.lng]}
            radius={m.category === 'hotel' ? 10 : 7}
            pathOptions={{ color: 'white', weight: 2, fillColor: COLORS[m.category] || '#555', fillOpacity: 0.95 }}
          >
            <Popup><b>{m.title}</b>{m.subtitle && <><br />{m.subtitle}</>}</Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}

export { COLORS as MAP_COLORS };
