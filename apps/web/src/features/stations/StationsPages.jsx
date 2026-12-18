import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import ArrowLeft from 'lucide-react/dist/esm/icons/arrow-left.js';
import Bike from 'lucide-react/dist/esm/icons/bike.js';
import CircleAlert from 'lucide-react/dist/esm/icons/circle-alert.js';
import Clock from 'lucide-react/dist/esm/icons/clock.js';
import History from 'lucide-react/dist/esm/icons/history.js';
import LocateFixed from 'lucide-react/dist/esm/icons/locate-fixed.js';
import MapPin from 'lucide-react/dist/esm/icons/map-pin.js';
import Plus from 'lucide-react/dist/esm/icons/plus.js';
import RefreshCw from 'lucide-react/dist/esm/icons/refresh-cw.js';
import Search from 'lucide-react/dist/esm/icons/search.js';
import X from 'lucide-react/dist/esm/icons/x.js';
import { api } from '../../lib/api.js';
import StationMap from './StationMap.jsx';
import './stations.css';

function prettyDistance(distance) {
  if (distance == null) return 'Distance unavailable';
  return distance < 1000 ? `${distance} m away` : `${(distance / 1000).toFixed(1)} km away`;
}

function StationCounts({ station, manager = false }) {
  return (
    <div className="station-count-grid">
      <div><b>{station.available_count}</b><span>Available</span></div>
      <div><b>{station.reserved_count}</b><span>Reserved</span></div>
      <div><b>{station.occupied_count}</b><span>On ride here</span></div>
      {manager && <div><b>{station.assigned_count}/{station.capacity}</b><span>Assigned / cap</span></div>}
    </div>
  );
}

export function UserStationsPage({ embedded = false }) {
  const [stations, setStations] = useState([]);
  const [stationCatalog, setStationCatalog] = useState([]);
  const [query, setQuery] = useState('');
  const [stationType, setStationType] = useState('');
  const [position, setPosition] = useState(null);
  const [selected, setSelected] = useState(null);
  const [returnStationId, setReturnStationId] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [bicycles, setBicycles] = useState([]);
  const [bicycleId, setBicycleId] = useState('');
  const [smartAvail, setSmartAvail] = useState(null);
  const [bookingQuote, setBookingQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (stationType) params.set('stationType', stationType);
      if (position) {
        params.set('latitude', position.latitude);
        params.set('longitude', position.longitude);
        params.set('radius', '50000');
      }
      const [result, catalog] = await Promise.all([api(`/stations?${params}`), api('/stations')]);
      setStations(result.stations || []);
      setStationCatalog(catalog.stations || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [position, query, stationType]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    let active = true;
    if (!bicycleId) {
      setBookingQuote(null);
      setQuoteError('');
      setQuoteLoading(false);
      return () => { active = false; };
    }

    setBookingQuote(null);
    setQuoteError('');
    setQuoteLoading(true);
    api('/bookings/quote', {
      method: 'POST',
      body: JSON.stringify({ bicycleId, estimatedDurationMinutes: durationMinutes })
    }).then((result) => {
      if (active) setBookingQuote(result);
    }).catch((err) => {
      if (active) setQuoteError(err.message);
    }).finally(() => {
      if (active) setQuoteLoading(false);
    });
    return () => { active = false; };
  }, [bicycleId, durationMinutes]);

  async function choosePickup(station) {
    setSelected(station);
    setReturnStationId(station.id);
    setBicycles([]);
    setBicycleId('');
    setMessage('');
    setSmartAvail(null);
    try {
      const [bikesRes, smartRes] = await Promise.all([
        station.available_count > 0 ? api(`/stations/${station.id}/bicycles`) : Promise.resolve({ bicycles: [] }),
        api(`/stations/${station.id}/smart-availability`)
      ]);
      setBicycles(bikesRes.bicycles || []);
      setSmartAvail(smartRes);
    } catch (e) {
      setError(e.message);
    }
  }

  async function reserve() {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await api('/bookings', {
        method: 'POST',
        body: JSON.stringify({
          bicycleId,
          pickupStationId: selected.id,
          returnStationId,
          estimatedDurationMinutes: Number(durationMinutes)
        })
      });
      setMessage(`Bicycle reserved! Estimated fare: ${bookingQuote.currency} ${Number(bookingQuote.estimatedFare).toFixed(2)}. Booking reference: ${result.booking.id}. Unlock QR code: ${result.booking.qr_token}`);
      await load();
      const refreshed = await api(`/stations/${selected.id}`);
      setSelected(refreshed.station);
      await choosePickup(refreshed.station);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function locate() {
    setError('');
    if (!navigator.geolocation) {
      setError('Location is not supported by this browser. Search by address instead.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setPosition({ latitude: coords.latitude, longitude: coords.longitude }),
      () => setError('Could not access your location. Search by address or try again.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  const expected10Min = smartAvail?.expectedAvailability?.withinTenMinutesCount > 0;
  const altStations = smartAvail?.alternativeStations || [];

  return (
    <main className={embedded ? 'space-y-5' : 'stations-page'}>
      {!embedded && (
        <header className="stations-header">
          <Link className="stations-back" to="/dashboard"><ArrowLeft size={16} /> Dashboard</Link>
          <div>
            <span className="eyebrow">FIND A RIDE</span>
            <h1>Stations & Smart Availability</h1>
            <p>Explore platform stations, live inventory, 10-minute expected returns, and nearby alternatives.</p>
          </div>
        </header>
      )}

      <form className="station-search flex-wrap" onSubmit={(e) => { e.preventDefault(); load(); }}>
        <label>
          <Search size={17} />
          <input aria-label="Search stations" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by station, neighbourhood, or address" />
        </label>
        <select
          aria-label="Station type"
          value={stationType}
          onChange={(e) => setStationType(e.target.value)}
          className="h-[46px] rounded-lg border border-[#dce5e0] bg-white px-3 text-xs text-[#173341]"
        >
          <option value="">All station types</option>
          <option value="standard">Standard Hub</option>
          <option value="college">College</option>
          <option value="housing_society">Housing Society</option>
          <option value="railway_station">Railway Station</option>
          <option value="shop">Partner Shop</option>
          <option value="community">Community Point</option>
        </select>
        <button type="button" className="secondary-button" onClick={locate}>
          <LocateFixed size={16} />{position ? 'Location on' : 'Use my location'}
        </button>
        <button className="primary-button">Search</button>
      </form>

      {error && (
        <div className="station-alert" role="alert">
          <CircleAlert size={16} />{error}
          <button type="button" onClick={() => setError('')} aria-label="Dismiss"><X size={15} /></button>
        </div>
      )}
      {message && <div className="station-success">{message}</div>}

      <div className="stations-user-grid">
        <section>
          <div className="section-heading">
            <div>
              <h2>Active stations</h2>
              <span>{loading ? 'Loading station records…' : `${stations.length} active station${stations.length === 1 ? '' : 's'}`}</span>
            </div>
            <button type="button" className="icon-button" onClick={load} title="Refresh stations"><RefreshCw size={16} /></button>
          </div>
          {loading ? (
            <div className="station-empty">Loading current availability…</div>
          ) : !stations.length ? (
            <div className="station-empty">No active stations match that search.</div>
          ) : (
            <div className="station-card-list">
              {stations.map((station) => (
                <article key={station.id} className={`station-card ${selected?.id === station.id ? 'selected' : ''}`}>
                  <button type="button" className="station-card-main" onClick={() => choosePickup(station)}>
                    <div className="station-card-title">
                      <span className="station-marker"><MapPin size={17} /></span>
                      <div>
                        <h3>{station.name}</h3>
                        <span>{station.address} · {(station.station_type || 'standard').replace('_', ' ')}</span>
                      </div>
                      <span className="station-distance">{prettyDistance(station.distance_m)}</span>
                    </div>
                    <StationCounts station={station} />
                    <div className="capacity-line">
                      <span>Capacity</span>
                      <b>{station.assigned_count} / {station.capacity}</b>
                      <span>{station.utilization_percent}% full</span>
                    </div>
                    {station.is_sample && <small className="sample-tag">Sample station</small>}
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="stations-map-section">
          <div className="section-heading">
            <div>
              <h2>Station map</h2>
              <span>OpenStreetMap · PostGIS approximate distance</span>
            </div>
          </div>
          <StationMap
            stations={stations}
            userPosition={position}
            onSelectStation={choosePickup}
            selectedStationId={selected?.id}
            discoveryMarkers
          />
          <div className="map-legend">
            <span><i className="legend-pin" />Station marker</span>
            <span>Pin number shows currently available bicycles</span>
          </div>
        </section>
      </div>

      {selected && (
        <section className="pickup-panel">
          <div className="pickup-heading">
            <div>
              <span className="eyebrow">SELECTED STATION</span>
              <h2>{selected.name}</h2>
              <span>{selected.address}</span>
              <span className={`mt-2 inline-flex w-fit rounded-full px-2.5 py-1 text-[10px] font-bold ${
                selected.available_count > 0 ? 'bg-[#e8f4ec] text-[#26784f]' : 'bg-[#fff4e5] text-[#9a5b13]'
              }`}>
                {selected.is_active
                  ? selected.available_count > 0
                    ? `${selected.available_count} bicycles available`
                    : 'No bicycles available'
                  : 'Station unavailable'}
              </span>
              {selected.is_sample && <small className="sample-tag">Sample location</small>}
            </div>
            <button type="button" className="icon-button" onClick={() => setSelected(null)} aria-label="Close pickup selection"><X size={17} /></button>
          </div>

          {!selected.available_count ? (
            <div className="recommendation-box">
              <b>No confirmed bicycles available at {selected.name} right now.</b>
              {smartAvail && (
                <div className="mt-2 space-y-2">
                  {expected10Min ? (
                    <div className="rounded-lg border border-[#efd8a0] bg-[#fff8e7] p-3 text-xs text-[#6e5214]">
                      <div className="flex items-center gap-1.5 font-bold">
                        <Clock size={14} />
                        Option 1: Wait approximately {smartAvail.expectedAvailability.earliestMinutes} minute(s)
                      </div>
                      <p className="mt-1">
                        {smartAvail.expectedAvailability.withinTenMinutesCount} active ride(s) expected to return within 10 minutes.
                        <strong> Unconfirmed estimate only</strong> — bicycle cannot be reserved until physically returned.
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-[#6d7d7b]">
                      {smartAvail.expectedAvailability.estimateStatus === 'insufficient_data'
                        ? 'Expected return estimates: no active rides returning within 10 minutes (limited historical return data).'
                        : 'No active rides are expected to return to this station within the next 10 minutes.'}
                    </p>
                  )}

                  <span className="block text-xs font-bold text-[#173341]">
                    {expected10Min ? 'Option 2: Travel to a nearby station with confirmed bicycles:' : 'Nearby stations with available bicycles:'}
                  </span>
                  {altStations.length ? (
                    <div className="grid gap-2">
                      {altStations.map((station) => (
                        <button key={station.id} type="button" className="recommendation-row" onClick={() => choosePickup(station)}>
                          <MapPin size={15} />
                          <span>
                            <b>{station.name}</b>
                            <small>{station.available_count} available · {prettyDistance(station.distance_m)}</small>
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#788682]">No nearby stations with available bicycles were found within 10 km.</p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="booking-selects !grid-cols-1 md:!grid-cols-4">
              <label>
                Available platform bicycle
                <select value={bicycleId} onChange={(e) => setBicycleId(e.target.value)}>
                  <option value="">Choose a bicycle</option>
                  {bicycles.map((bike) => (
                    <option key={bike.id} value={bike.id}>
                      {bike.name}{bike.serial_number ? ` · ${bike.serial_number}` : ''} ({bike.currency || 'INR'} {Number(bike.rate_per_km ?? 3).toFixed(2)}/km)
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Return station
                <select value={returnStationId} onChange={(e) => setReturnStationId(e.target.value)}>
                  {stationCatalog.filter((s) => s.is_active).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {s.available_count} avail · {s.assigned_count}/{s.capacity}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Estimated duration
                <select value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))}>
                  <option value={30}>30 minutes</option>
                  <option value={60}>1 hour</option>
                  <option value={120}>2 hours</option>
                  <option value={240}>4 hours</option>
                </select>
              </label>
              <div className="self-center text-xs text-[#526861]" aria-live="polite">
                {quoteLoading ? 'Calculating estimate…' : bookingQuote
                  ? <>Estimated fare: <strong>{bookingQuote.currency} {Number(bookingQuote.estimatedFare).toFixed(2)}</strong> ({bookingQuote.estimatedDistanceKm} km estimate × {bookingQuote.pricing.ratePerKm} {bookingQuote.currency}/km)</>
                  : quoteError ? <span className="text-[#a34231]">{quoteError}</span> : 'Select a bicycle for an estimate.'}
              </div>
              <button type="button" disabled={!bicycleId || !returnStationId || busy || quoteLoading || !bookingQuote} className="primary-button" onClick={reserve}>
                {busy ? 'Reserving…' : 'Reserve bicycle'} <Bike size={16} />
              </button>
              <small>Availability and return dock capacity are verified transactionally in PostgreSQL.</small>
            </div>
          )}
        </section>
      )}
    </main>
  );
}

const blankManagerBike = {
  name: '',
  brand: '',
  model: '',
  bicycleType: 'city',
  description: '',
  condition: 'good',
  stationId: '',
  serialNumber: ''
};

export function ManagerBicyclesPage({ embedded = false }) {
  const [bicycles, setBicycles] = useState([]);
  const [stations, setStations] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(blankManagerBike);
  const [pending, setPending] = useState({});
  const [historyModal, setHistoryModal] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [bikeData, stationData] = await Promise.all([api('/manager/bicycles'), api('/manager/stations')]);
      setBicycles(bikeData.bicycles || []);
      setStations(stationData.stations || []);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function openNew() {
    setEditingId(null);
    setForm({ ...blankManagerBike, stationId: stations.find((s) => s.is_active)?.id || '' });
    setShowForm(true);
    setError('');
  }

  function openEdit(bike) {
    setEditingId(bike.id);
    setForm({
      name: bike.name || '',
      brand: bike.brand || '',
      model: bike.model || '',
      bicycleType: bike.bicycle_type || 'city',
      description: bike.description || '',
      condition: bike.condition || 'good',
      stationId: bike.station_id || '',
      serialNumber: bike.serial_number || ''
    });
    setShowForm(true);
    setError('');
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const payload = {
        ...form,
        stationId: form.stationId || null,
        serialNumber: form.serialNumber || undefined
      };
      if (editingId) {
        await api(`/manager/bicycles/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) });
        setMessage('Platform bicycle updated.');
      } else {
        await api('/manager/bicycles', { method: 'POST', body: JSON.stringify(payload) });
        setMessage('Platform bicycle added.');
      }
      setShowForm(false);
      setEditingId(null);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveStatus(bike) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api(`/manager/bicycles/${bike.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: pending[bike.id] || bike.status })
      });
      setMessage('Bicycle status updated.');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteBicycle(id) {
    setBusy(true);
    setError('');
    try {
      const res = await api(`/manager/bicycles/${id}`, { method: 'DELETE' });
      setMessage(res?.deactivated ? 'Bicycle has historical bookings and was deactivated.' : 'Bicycle deleted.');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function viewHistory(bike) {
    setError('');
    try {
      const [hist, last] = await Promise.all([
        api(`/manager/bicycles/${bike.id}/history`),
        api(`/manager/bicycles/${bike.id}/last-user`).catch(() => ({ lastUser: null }))
      ]);
      setHistoryModal({ bike, history: hist.history, lastUser: last.lastUser });
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <main className={embedded ? 'space-y-5' : 'stations-page'}>
      {!embedded && (
        <header className="stations-header">
          <Link className="stations-back" to="/manager/dashboard"><ArrowLeft size={16} /> Dashboard</Link>
          <div>
            <span className="eyebrow">FLEET OPERATIONS</span>
            <h1>Platform bicycles</h1>
            <p>Manage platform fleet, station assignments, maintenance states, and ride history.</p>
          </div>
        </header>
      )}

      {error && <div className="station-alert" role="alert"><CircleAlert size={16} />{error}</div>}
      {message && <div className="station-success">{message}</div>}

      <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
        <div className="section-heading">
          <div>
            <h2>Fleet inventory ({bicycles.length})</h2>
            <span>Platform and user-owned fleet overview</span>
          </div>
          <div className="flex gap-2">
            <button type="button" className="icon-button" onClick={load} title="Refresh inventory"><RefreshCw size={16} /></button>
            <button type="button" className="primary-button !h-9 !text-xs" onClick={openNew}><Plus size={16} /> Add platform bicycle</button>
          </div>
        </div>

        {!bicycles.length ? (
          <div className="station-empty">No bicycles recorded yet.</div>
        ) : (
          <div className="station-card-list">
            {bicycles.map((b) => (
              <article className="station-card p-4" key={b.id}>
                <div className="station-card-title">
                  <span className="station-marker"><Bike size={17} /></span>
                  <div>
                    <h3>{b.name} {b.ownership_type === 'user' ? '(P2P User-owned)' : ''}</h3>
                    <span>{b.brand || 'No brand'} · {b.model || 'No model'} · {b.bicycle_type || 'city'} {b.serial_number ? `· SN: ${b.serial_number}` : ''}</span>
                  </div>
                  <span className={`status-pill ${b.status === 'available' ? 'active' : b.status === 'in_ride' || b.status === 'reserved' ? 'orange' : 'inactive'}`}>
                    {b.status.replace('_', ' ')}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[#526861]">
                  <span>Location: <strong>{b.station_name || b.pickup_location || 'Unassigned'}</strong></span>
                  <span>Condition: <strong>{b.condition || 'good'}</strong></span>
                  <span>Rate: <strong>Application pricing</strong></span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" className="secondary-button !h-8 !px-3 !text-xs" onClick={() => viewHistory(b)}>
                    <History size={13} /> History & Last User
                  </button>
                  {b.ownership_type === 'platform' && (
                    <>
                      <button type="button" className="secondary-button !h-8 !px-3 !text-xs" onClick={() => openEdit(b)}>
                        Edit / Assign Station
                      </button>
                      <select
                        aria-label={`Status for ${b.name}`}
                        className="h-8 rounded-lg border border-[#dce5e0] bg-white px-2 text-xs"
                        value={pending[b.id] ?? b.status}
                        disabled={['reserved', 'in_ride'].includes(b.status)}
                        onChange={(e) => setPending((v) => ({ ...v, [b.id]: e.target.value }))}
                      >
                        <option value="available">Available</option>
                        <option value="under_maintenance">Under maintenance</option>
                        <option value="unavailable">Unavailable</option>
                        <option value="stolen">Stolen</option>
                      </select>
                      <button
                        type="button"
                        className="secondary-button !h-8 !px-3 !text-xs"
                        disabled={busy || ['reserved', 'in_ride'].includes(b.status)}
                        onClick={() => saveStatus(b)}
                      >
                        Save status
                      </button>
                      <button type="button" className="text-xs font-semibold text-[#a34231] px-2" disabled={busy} onClick={() => deleteBicycle(b.id)}>
                        Remove
                      </button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {showForm && (
        <div className="station-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowForm(false); }}>
          <section className="station-modal">
            <div className="section-heading">
              <div><span className="eyebrow">{editingId ? 'EDIT BICYCLE' : 'NEW BICYCLE'}</span><h2>{editingId ? 'Edit platform bicycle' : 'Add platform bicycle'}</h2></div>
              <button type="button" className="icon-button" onClick={() => setShowForm(false)} aria-label="Close"><X size={17} /></button>
            </div>
            <form className="station-form" onSubmit={save}>
              <label>Bicycle name<input required minLength={1} maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
              <div className="station-form-row">
                <label>Serial number (optional)<input value={form.serialNumber} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} maxLength={100} /></label>
                <label>Brand<input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} maxLength={100} /></label>
              </div>
              <div className="station-form-row">
                <label>Model<input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} maxLength={100} /></label>
                <label>Type
                  <select className="h-[39px] rounded-lg border border-[#dce5e0] px-2.5 text-xs" value={form.bicycleType} onChange={(e) => setForm({ ...form, bicycleType: e.target.value })}>
                    <option value="road">Road</option><option value="mountain">Mountain</option><option value="hybrid">Hybrid</option>
                    <option value="city">City</option><option value="electric">Electric</option><option value="folding">Folding</option>
                    <option value="cargo">Cargo</option><option value="other">Other</option>
                  </select>
                </label>
              </div>
              <div className="station-form-row">
                <label>Condition
                  <select className="h-[39px] rounded-lg border border-[#dce5e0] px-2.5 text-xs" value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })}>
                    <option value="excellent">Excellent</option><option value="good">Good</option>
                    <option value="fair">Fair</option><option value="poor">Poor</option>
                  </select>
                </label>
                <label>Assign to station
                  <select className="h-[39px] rounded-lg border border-[#dce5e0] px-2.5 text-xs" value={form.stationId} onChange={(e) => setForm({ ...form, stationId: e.target.value })}>
                    <option value="">Unassigned</option>
                    {stations.filter((s) => s.is_active).map((s) => (
                      <option key={s.id} value={s.id}>{s.name} · {s.assigned_count}/{s.capacity}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="station-form-actions">
                <button type="button" className="secondary-button" onClick={() => setShowForm(false)}>Cancel</button>
                <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : editingId ? 'Save changes' : 'Add bicycle'}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {historyModal && (
        <div className="station-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setHistoryModal(null); }}>
          <section className="station-modal">
            <div className="section-heading">
              <div><span className="eyebrow">USAGE & HISTORY</span><h2>{historyModal.bike.name}</h2></div>
              <button type="button" className="icon-button" onClick={() => setHistoryModal(null)}><X size={17} /></button>
            </div>

            {historyModal.lastUser && historyModal.lastUser.user_id ? (
              <div className="mb-4 rounded-xl border border-[#dce8e0] bg-[#f7faf8] p-3.5 text-xs">
                <strong className="block text-[#26784f]">Last Recorded User</strong>
                <div className="mt-1 grid grid-cols-2 gap-1.5 text-[#173341]">
                  <span>Name: <b>{historyModal.lastUser.user_name}</b></span>
                  <span>Phone: <b>{historyModal.lastUser.user_phone}</b></span>
                  <span>Booking: <b>{historyModal.lastUser.booking_id?.slice(0, 8)}</b></span>
                  <span>Status: <b>{historyModal.lastUser.booking_status}</b></span>
                  <span>Pickup: <b>{historyModal.lastUser.pickup_station || '—'}</b></span>
                  <span>Drop-off: <b>{historyModal.lastUser.dropoff_station || '—'}</b></span>
                </div>
              </div>
            ) : (
              <p className="mb-4 text-xs text-[#73838a]">No ride history recorded for this bicycle yet.</p>
            )}

            <h3 className="text-xs font-bold uppercase tracking-wider text-[#526861]">Recent Rides</h3>
            <div className="mt-2 max-h-48 space-y-2 overflow-y-auto">
              {!historyModal.history?.rides?.length ? (
                <p className="text-xs text-[#73838a]">No bookings found.</p>
              ) : (
                historyModal.history.rides.map((r) => (
                  <div key={r.booking_id} className="rounded-lg border border-[#e7ece9] p-2.5 text-xs">
                    <div className="flex justify-between font-bold text-[#122b3a]">
                      <span>{r.user_name} ({r.status})</span>
                      <span>{r.duration_minutes ? `${r.duration_minutes} min` : ''}</span>
                    </div>
                    <div className="text-[11px] text-[#617775]">
                      {r.pickup_station || 'P2P'} → {r.return_station || 'P2P'} · {new Date(r.reserved_at).toLocaleString()}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

const blankStation = {
  name: '',
  address: '',
  stationType: 'standard',
  latitude: '',
  longitude: '',
  capacity: 20,
  targetInventory: 5,
  isSample: false,
  sampleLabel: ''
};

export function ManagerStationsPage({ embedded = false }) {
  const [stations, setStations] = useState([]);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(blankStation);
  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [inventoryModal, setInventoryModal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [bikeForms, setBikeForms] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      const result = await api(`/manager/stations?${params}`);
      setStations(result.stations || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  function startEdit(station) {
    setEditing(station.id);
    setForm({
      name: station.name,
      address: station.address,
      stationType: station.station_type || 'standard',
      latitude: station.latitude,
      longitude: station.longitude,
      capacity: station.capacity,
      targetInventory: station.target_inventory,
      isSample: Boolean(station.is_sample),
      sampleLabel: station.sample_label || ''
    });
    setShowForm(true);
    setError('');
  }

  function startNew() {
    setEditing(null);
    setForm(blankStation);
    setShowForm(true);
    setError('');
  }

  function setCoord(coords) {
    setForm((current) => ({ ...current, ...coords }));
  }

  async function saveStation(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const payload = {
        ...form,
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
        capacity: Number(form.capacity),
        targetInventory: Number(form.targetInventory)
      };
      await api(editing ? `/manager/stations/${editing}` : '/manager/stations', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      setShowForm(false);
      setMessage(editing ? 'Station updated.' : 'Station created.');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(station) {
    setError('');
    try {
      await api(`/manager/stations/${station.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !station.is_active })
      });
      setMessage(station.is_active ? 'Station deactivated.' : 'Station activated.');
      await load();
    } catch (e) {
      setError(e.message);
    }
  }

  async function addBike(station) {
    const values = bikeForms[station.id] || { name: '', serialNumber: '' };
    if (!values.name.trim()) {
      setError('Enter a bicycle name before adding it.');
      return;
    }
    setError('');
    try {
      await api(`/manager/stations/${station.id}/bicycles`, { method: 'POST', body: JSON.stringify(values) });
      setBikeForms((current) => ({ ...current, [station.id]: { name: '', serialNumber: '' } }));
      setMessage(`Platform bicycle added to ${station.name}.`);
      await load();
    } catch (e) {
      setError(e.message);
    }
  }

  async function openInventory(station) {
    setError('');
    try {
      const data = await api(`/manager/stations/${station.id}/inventory`);
      setInventoryModal(data);
    } catch (e) {
      setError(e.message);
    }
  }

  async function removeBikeFromStation(stationId, bikeId) {
    setError('');
    try {
      await api(`/manager/stations/${stationId}/bicycles/${bikeId}`, { method: 'DELETE' });
      const data = await api(`/manager/stations/${stationId}/inventory`);
      setInventoryModal(data);
      setMessage('Bicycle unassigned from station.');
      await load();
    } catch (e) {
      setError(e.message);
    }
  }

  const summary = useMemo(
    () =>
      stations.reduce(
        (totals, s) => ({
          capacity: totals.capacity + s.capacity,
          assigned: totals.assigned + s.assigned_count,
          available: totals.available + s.available_count,
          shortages: totals.shortages + (s.shortage_count > 0 ? 1 : 0),
          surpluses: totals.surpluses + (s.surplus_count > 0 ? 1 : 0)
        }),
        { capacity: 0, assigned: 0, available: 0, shortages: 0, surpluses: 0 }
      ),
    [stations]
  );

  return (
    <main className={embedded ? 'space-y-5' : 'stations-page manager-stations-page'}>
      {!embedded && (
        <header className="stations-header manager-stations-header">
          <Link className="stations-back" to="/manager/dashboard"><ArrowLeft size={16} /> Manager dashboard</Link>
          <div>
            <span className="eyebrow">FLEET OPERATIONS</span>
            <h1>Station management</h1>
            <p>Manage stations, virtual community hubs, capacity, and fleet inventory.</p>
          </div>
          <button type="button" className="primary-button" onClick={startNew}><Plus size={17} /> Add station</button>
        </header>
      )}

      {embedded && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="eyebrow">STATION NETWORK</span>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#122b3a]">Stations & Virtual Hubs</h2>
          </div>
          <button type="button" className="primary-button !h-10 !text-xs" onClick={startNew}><Plus size={16} /> Add station</button>
        </div>
      )}

      {error && (
        <div className="station-alert" role="alert">
          <CircleAlert size={16} />{error}
          <button type="button" onClick={() => setError('')} aria-label="Dismiss"><X size={15} /></button>
        </div>
      )}
      {message && (
        <div className="station-success">
          {message}
          <button type="button" onClick={() => setMessage('')} aria-label="Dismiss"><X size={15} /></button>
        </div>
      )}

      {showForm && (
        <div className="station-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowForm(false); }}>
          <section className="station-modal">
            <div className="section-heading">
              <div><span className="eyebrow">{editing ? 'EDIT STATION' : 'NEW STATION'}</span><h2>{editing ? 'Station details' : 'Add bicycle station'}</h2></div>
              <button type="button" className="icon-button" onClick={() => setShowForm(false)} aria-label="Close"><X size={17} /></button>
            </div>
            <form onSubmit={saveStation} className="station-form">
              <label>Station name<input required minLength={2} maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Central Park North" /></label>
              <label>Address<input required minLength={3} maxLength={300} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Street, neighbourhood, city" /></label>
              <label>Station type
                <select className="h-[39px] rounded-lg border border-[#dce5e0] px-2.5 text-xs" value={form.stationType} onChange={(e) => setForm({ ...form, stationType: e.target.value })}>
                  <option value="standard">Standard Station</option>
                  <option value="college">College / Campus</option>
                  <option value="housing_society">Housing Society</option>
                  <option value="railway_station">Railway / Metro Station</option>
                  <option value="shop">Partner Shop</option>
                  <option value="community">Community Location</option>
                </select>
              </label>
              <div className="station-form-row">
                <label>Latitude<input type="number" required step="any" min="-90" max="90" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} /></label>
                <label>Longitude<input type="number" required step="any" min="-180" max="180" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} /></label>
              </div>
              <div className="station-form-row">
                <label>Maximum capacity<input type="number" required min="1" max="10000" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} /></label>
                <label>Target available bikes<input type="number" required min="0" max={form.capacity || 10000} value={form.targetInventory} onChange={(e) => setForm({ ...form, targetInventory: e.target.value })} /></label>
              </div>
              <div className="station-pick-hint"><MapPin size={15} /> Click the map to set station coordinates.</div>
              <StationMap stations={editing ? stations.filter((s) => s.id === editing) : []} onPickCoordinates={setCoord} className="station-form-map" />
              <div className="station-form-actions">
                <button type="button" className="secondary-button" onClick={() => setShowForm(false)}>Cancel</button>
                <button disabled={busy} className="primary-button">{busy ? 'Saving…' : editing ? 'Save changes' : 'Create station'}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      <section className="manager-station-kpis">
        <div><span>Stations</span><b>{loading ? '—' : stations.length}</b><small>active and inactive</small></div>
        <div><span>Platform bicycles</span><b>{loading ? '—' : summary.assigned}</b><small>{loading ? '' : `${summary.available} currently available`}</small></div>
        <div><span>Fleet utilization</span><b>{loading || !summary.capacity ? '—' : `${Math.round((summary.assigned / summary.capacity) * 100)}%`}</b><small>assigned / total capacity</small></div>
        <div><span>Supply balance</span><b>{loading ? '—' : `${summary.shortages} / ${summary.surpluses}`}</b><small>shortage / surplus stations</small></div>
      </section>

      <section className="manager-map-card">
        <div className="section-heading"><div><h2>Station map</h2><span>OpenStreetMap · live availability</span></div></div>
        <StationMap stations={stations} />
      </section>

      <section className="manager-station-list">
        <div className="section-heading">
          <div><h2>Station inventory & activity</h2><span>Counts are derived from platform bicycles and active bookings.</span></div>
          <form onSubmit={(e) => { e.preventDefault(); load(); }} className="manager-station-search">
            <Search size={15} />
            <input aria-label="Search stations" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search stations" />
            <button>Search</button>
          </form>
        </div>

        {loading ? (
          <div className="station-empty">Loading live station records…</div>
        ) : !stations.length ? (
          <div className="station-empty">No stations created yet. Click “Add station” to begin.</div>
        ) : (
          <div className="manager-station-cards">
            {stations.map((station) => (
              <article className="manager-station-card" key={station.id}>
                <div className="manager-station-top">
                  <div>
                    <div className="manager-station-title">
                      <h3>{station.name}</h3>
                      <span className={`status-pill ${station.is_active ? 'active' : 'inactive'}`}>{station.is_active ? 'Active' : 'Inactive'}</span>
                      <span className="rounded-full bg-[#eef2ff] px-2 py-0.5 text-[10px] font-bold uppercase text-[#3730a3]">
                        {(station.station_type || 'standard').replace('_', ' ')}
                      </span>
                      {station.is_sample && <span className="sample-tag">Sample station</span>}
                    </div>
                    <p>{station.address}</p>
                    <small>{station.latitude.toFixed(5)}, {station.longitude.toFixed(5)}</small>
                  </div>
                  <div className="station-actions">
                    <button type="button" className="secondary-button" onClick={() => openInventory(station)}>Inventory</button>
                    <button type="button" className="secondary-button" onClick={() => startEdit(station)}>Edit</button>
                    <button type="button" className="secondary-button" onClick={() => toggle(station)}>{station.is_active ? 'Deactivate' : 'Activate'}</button>
                  </div>
                </div>
                <StationCounts station={station} manager />
                <div className="manager-station-metrics">
                  <div><span>Utilization</span><b>{station.utilization_percent}%</b><div className="utilization-track"><i style={{ width: `${Math.min(station.utilization_percent, 100)}%` }} /></div></div>
                  <div><span>Booking activity</span><b>{station.bookings_last_7_days} <small>last 7 days</small></b></div>
                  <div><span>Supply balance</span><b className={station.shortage_count ? 'metric-shortage' : station.surplus_count ? 'metric-surplus' : ''}>{station.shortage_count ? `${station.shortage_count} below target` : station.surplus_count ? `${station.surplus_count} above target` : 'At target'}</b></div>
                </div>
                <details className="add-fleet-details">
                  <summary><Plus size={15} /> Add platform bicycle to this station</summary>
                  <div className="add-fleet-row">
                    <input aria-label="Bicycle name" placeholder="Bicycle name" value={(bikeForms[station.id] || {}).name || ''} onChange={(e) => setBikeForms({ ...bikeForms, [station.id]: { ...(bikeForms[station.id] || {}), name: e.target.value } })} />
                    <input aria-label="Optional bicycle serial number" placeholder="Serial number (optional)" value={(bikeForms[station.id] || {}).serialNumber || ''} onChange={(e) => setBikeForms({ ...bikeForms, [station.id]: { ...(bikeForms[station.id] || {}), serialNumber: e.target.value } })} />
                    <button type="button" className="primary-button" onClick={() => addBike(station)}>Add bicycle</button>
                  </div>
                  <small>Capacity is enforced atomically by PostgreSQL triggers.</small>
                </details>
              </article>
            ))}
          </div>
        )}
      </section>

      {inventoryModal && (
        <div className="station-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setInventoryModal(null); }}>
          <section className="station-modal">
            <div className="section-heading">
              <div><span className="eyebrow">STATION INVENTORY</span><h2>{inventoryModal.station.name}</h2></div>
              <button type="button" className="icon-button" onClick={() => setInventoryModal(null)}><X size={17} /></button>
            </div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#526861]">Assigned Platform Bicycles ({inventoryModal.bicycles.length})</h3>
            <div className="mt-2 max-h-56 space-y-2 overflow-y-auto">
              {!inventoryModal.bicycles.length ? (
                <p className="text-xs text-[#73838a]">No bicycles assigned here.</p>
              ) : (
                inventoryModal.bicycles.map((b) => (
                  <div key={b.id} className="flex items-center justify-between rounded-lg border border-[#e7ece9] p-2.5 text-xs">
                    <div>
                      <strong>{b.name}</strong> {b.serial_number ? `(${b.serial_number})` : ''} · <span className="uppercase text-[#26784f]">{b.status}</span>
                    </div>
                    {!['reserved', 'in_ride'].includes(b.status) && (
                      <button type="button" className="text-xs font-semibold text-[#a34231] hover:underline" onClick={() => removeBikeFromStation(inventoryModal.station.id, b.id)}>
                        Remove from station
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
