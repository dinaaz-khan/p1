import { useEffect } from 'react';
import { divIcon } from 'leaflet';
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import './station-map-markers.css';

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

function StationPopup({ station }) {
  const availableCount = Number(station.available_count) || 0;
  const availability = !station.is_active
    ? 'Deactivated station'
    : availableCount > 0
      ? `${availableCount} bicycles available`
      : 'No bicycles available';

  return (
    <Popup>
      <div className="map-popup">
        <b>{station.name}</b>
        <span>{station.address}</span>
        <span className="capitalize">{(station.station_type || 'standard').replace('_', ' ')} station</span>
        <span>{availability} · {station.assigned_count}/{station.capacity} assigned</span>
        {station.distance_m != null && <span>{(station.distance_m / 1000).toFixed(1)} km away</span>}
        {station.is_sample && <small>Sample location · {station.sample_label}</small>}
      </div>
    </Popup>
  );
}

export default function StationMap({
  stations = [],
  userPosition = null,
  onPickCoordinates,
  onSelectStation,
  selectedStationId = null,
  discoveryMarkers = false,
  className = ''
}) {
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

      {stations.map((station) => {
        const selected = station.id === selectedStationId;
        const eventHandlers = onSelectStation ? { click: () => onSelectStation(station) } : undefined;

        if (discoveryMarkers) {
          const availableCount = Number(station.available_count) || 0;
          const icon = divIcon({
            className: 'station-discovery-pin-icon',
            html: `<span class="station-discovery-pin${selected ? ' station-discovery-pin-selected' : ''}"><span>${availableCount}</span></span>`,
            iconSize: [36, 44],
            iconAnchor: [18, 40],
            popupAnchor: [0, -38]
          });
          return (
            <Marker
              key={station.id}
              position={[station.latitude, station.longitude]}
              icon={icon}
              eventHandlers={eventHandlers}
            >
              <StationPopup station={station} />
            </Marker>
          );
        }

        return (
          <CircleMarker
            key={station.id}
            center={[station.latitude, station.longitude]}
            radius={station.is_active ? 9 : 7}
            eventHandlers={eventHandlers}
            pathOptions={{
              color: station.is_active ? (station.available_count > 0 ? '#23784f' : '#c26d42') : '#7f8b8c',
              fillColor: station.is_active ? (station.available_count > 0 ? '#52a878' : '#e5a77e') : '#aab3b2',
              fillOpacity: 0.92,
              weight: 2
            }}
          >
            <StationPopup station={station} />
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
