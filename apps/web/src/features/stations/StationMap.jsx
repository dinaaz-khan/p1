import { useEffect } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

function MapClick({ onPickCoordinates }) {
  useMapEvents({
    click(event) {
      onPickCoordinates?.({
        latitude: Number(event.latlng.lat.toFixed(6)),
        longitude: Number(event.latlng.lng.toFixed(6))
      });
    }
  });
  return null;
}

function FitStations({ stations, userPosition }) {
  const map = useMap();
  useEffect(() => {
    const points = stations.map((s) => [s.latitude, s.longitude]);
    if (userPosition?.latitude != null && userPosition?.longitude != null) {
      points.push([userPosition.latitude, userPosition.longitude]);
    }
    if (!points.length) return;
    if (points.length === 1) map.setView(points[0], 14);
    else map.fitBounds(points, { padding: [32, 32], maxZoom: 14 });
  }, [map, stations, userPosition]);
  return null;
}

export default function StationMap({ stations = [], userPosition = null, onPickCoordinates, onSelectStation, className = '' }) {
  const center = stations.length
    ? [stations[0].latitude, stations[0].longitude]
    : userPosition
      ? [userPosition.latitude, userPosition.longitude]
      : [20.5937, 78.9629];

  return (
    <MapContainer center={center} zoom={stations.length ? 12 : 4} scrollWheelZoom className={`station-map ${className}`}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitStations stations={stations} userPosition={userPosition} />
      <MapClick onPickCoordinates={onPickCoordinates} />

      {userPosition && (
        <CircleMarker
          center={[userPosition.latitude, userPosition.longitude]}
          radius={8}
          pathOptions={{ color: '#1d4ed8', fillColor: '#3b82f6', fillOpacity: 0.9, weight: 2 }}
        >
          <Popup>
            <div className="map-popup">
              <b>Your location</b>
              <span>Approximate browser geolocation</span>
            </div>
          </Popup>
        </CircleMarker>
      )}

      {stations.map((station) => (
        <CircleMarker
          key={station.id}
          center={[station.latitude, station.longitude]}
          radius={station.is_active ? 9 : 7}
          eventHandlers={onSelectStation ? { click: () => onSelectStation(station) } : undefined}
          pathOptions={{
            color: station.is_active ? (station.available_count > 0 ? '#23784f' : '#c26d42') : '#7f8b8c',
            fillColor: station.is_active ? (station.available_count > 0 ? '#52a878' : '#e5a77e') : '#aab3b2',
            fillOpacity: 0.92,
            weight: 2
          }}
        >
          <Popup>
            <div className="map-popup">
              <b>{station.name}</b>
              <span className="capitalize">{(station.station_type || 'standard').replace('_', ' ')} station</span>
              <span>{station.is_active ? `${station.available_count} available · ${station.capacity} capacity` : 'Deactivated station'}</span>
              {station.distance_m != null && <span>{(station.distance_m / 1000).toFixed(1)} km away</span>}
              {station.is_sample && <small>Sample location · {station.sample_label}</small>}
            </div>
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
