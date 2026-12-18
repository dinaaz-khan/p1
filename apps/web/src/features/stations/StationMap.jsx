import { useEffect } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

function MapClick({ onPickCoordinates }) {
  useMapEvents({ click(event) { onPickCoordinates?.({ latitude: Number(event.latlng.lat.toFixed(6)), longitude: Number(event.latlng.lng.toFixed(6)) }); } });
  return null;
}

function FitStations({ stations }) {
  const map = useMap();
  useEffect(() => {
    if (!stations.length) return;
    if (stations.length === 1) map.setView([stations[0].latitude, stations[0].longitude], 14);
    else map.fitBounds(stations.map((station) => [station.latitude, station.longitude]), { padding: [32, 32], maxZoom: 14 });
  }, [map, stations]);
  return null;
}

export default function StationMap({ stations = [], onPickCoordinates, className = '' }) {
  const center = stations.length ? [stations[0].latitude, stations[0].longitude] : [20.5937, 78.9629];
  return <MapContainer center={center} zoom={stations.length ? 12 : 4} scrollWheelZoom className={`station-map ${className}`}>
    <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
    <FitStations stations={stations}/><MapClick onPickCoordinates={onPickCoordinates}/>
    {stations.map((station) => <CircleMarker key={station.id} center={[station.latitude, station.longitude]} radius={station.is_active ? 9 : 7}
      pathOptions={{ color: station.is_active ? (station.available_count > 0 ? '#23784f' : '#c26d42') : '#7f8b8c', fillColor: station.is_active ? (station.available_count > 0 ? '#52a878' : '#e5a77e') : '#aab3b2', fillOpacity: 0.92, weight: 2 }}>
      <Popup><div className="map-popup"><b>{station.name}</b><span>{station.is_active ? `${station.available_count} available · ${station.capacity} capacity` : 'Deactivated station'}</span>{station.distance_m != null && <span>{(station.distance_m / 1000).toFixed(1)} km away</span>}{station.is_sample && <small>Sample location · {station.sample_label}</small>}</div></Popup>
    </CircleMarker>)}
  </MapContainer>;
}
