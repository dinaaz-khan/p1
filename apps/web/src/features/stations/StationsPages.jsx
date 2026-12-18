import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import ArrowLeft from 'lucide-react/dist/esm/icons/arrow-left.js';
import Bike from 'lucide-react/dist/esm/icons/bike.js';
import CircleAlert from 'lucide-react/dist/esm/icons/circle-alert.js';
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
  return <div className="station-count-grid">
    <div><b>{station.available_count}</b><span>Available</span></div>
    <div><b>{station.reserved_count}</b><span>Reserved</span></div>
    <div><b>{station.occupied_count}</b><span>On ride here</span></div>
    {manager && <div><b>{station.assigned_count}/{station.capacity}</b><span>Assigned / capacity</span></div>}
  </div>;
}

export function UserStationsPage() {
  const [stations, setStations] = useState([]);
  const [stationCatalog, setStationCatalog] = useState([]);
  const [query, setQuery] = useState('');
  const [position, setPosition] = useState(null);
  const [selected, setSelected] = useState(null);
  const [returnStationId, setReturnStationId] = useState('');
  const [bicycles, setBicycles] = useState([]);
  const [bicycleId, setBicycleId] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [suggestions, setSuggestions] = useState([]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (position) { params.set('latitude', position.latitude); params.set('longitude', position.longitude); params.set('radius', '25000'); }
      const [result, catalog] = await Promise.all([api(`/stations?${params}`), api('/stations')]);
      setStations(result.stations);
      setStationCatalog(catalog.stations);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [position, query]);
  useEffect(() => { load(); }, [load]);

  async function choosePickup(station) {
    setSelected(station); setReturnStationId(station.id); setBicycles([]); setBicycleId(''); setMessage(''); setSuggestions([]);
    if (!station.available_count) {
      try {
        const nearby = await api(`/stations/nearby?latitude=${station.latitude}&longitude=${station.longitude}&radius=5000`);
        setSuggestions(nearby.stations.filter((candidate)=>candidate.id!==station.id&&candidate.available_count>0).slice(0,3));
      } catch (e) { setError(e.message); }
      return;
    }
    try { const result = await api(`/stations/${station.id}/bicycles`); setBicycles(result.bicycles); }
    catch (e) { setError(e.message); }
  }

  async function reserve() {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await api('/bookings', { method: 'POST', body: JSON.stringify({ bicycleId, pickupStationId: selected.id, returnStationId }) });
      setMessage(`Bicycle reserved. Booking reference: ${result.booking.id}`);
      await load();
      const refreshed = await api(`/stations/${selected.id}`); setSelected(refreshed.station);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  const recommendations = useMemo(() => {
    if (!selected || selected.available_count > 0) return [];
    return suggestions;
  }, [selected, suggestions]);

  function locate() {
    setError('');
    if (!navigator.geolocation) { setError('Location is not supported by this browser. Search by address instead.'); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => setPosition({ latitude: coords.latitude, longitude: coords.longitude }),
      () => setError('Could not access your location. Search by address or try again.'), { enableHighAccuracy: true, timeout: 10000 });
  }

  return <main className="stations-page">
    <header className="stations-header"><Link className="stations-back" to="/dashboard"><ArrowLeft size={16}/> Dashboard</Link><div><span className="eyebrow">FIND A RIDE</span><h1>Stations near you</h1><p>Explore platform bicycle stations and choose where to pick up and return.</p></div></header>
    <form className="station-search" onSubmit={(event)=>{event.preventDefault();load();}}><label><Search size={17}/><input aria-label="Search stations" value={query} onChange={(e)=>setQuery(e.target.value)} placeholder="Search by station, neighbourhood or address"/></label><button type="button" className="secondary-button" onClick={locate}><LocateFixed size={16}/>{position ? 'Location on' : 'Use my location'}</button><button className="primary-button">Search</button></form>
    {error && <div className="station-alert" role="alert"><CircleAlert size={16}/>{error}<button onClick={()=>setError('')} aria-label="Dismiss"><X size={15}/></button></div>}
    {message && <div className="station-success">{message}</div>}
    <div className="stations-user-grid"><section><div className="section-heading"><div><h2>Available stations</h2><span>{loading ? 'Loading station records…' : `${stations.length} active station${stations.length===1?'':'s'}`}</span></div><button className="icon-button" onClick={load} title="Refresh stations"><RefreshCw size={16}/></button></div>
      {loading ? <div className="station-empty">Loading current availability…</div> : !stations.length ? <div className="station-empty">No stations match that search. Try a nearby area or clear the search.</div> : <div className="station-card-list">{stations.map((station)=><article key={station.id} className={`station-card ${selected?.id===station.id?'selected':''}`}>
        <button className="station-card-main" onClick={()=>choosePickup(station)}><div className="station-card-title"><span className="station-marker"><MapPin size={17}/></span><div><h3>{station.name}</h3><span>{station.address}</span></div><span className="station-distance">{prettyDistance(station.distance_m)}</span></div><StationCounts station={station}/><div className="capacity-line"><span>Capacity</span><b>{station.assigned_count} / {station.capacity}</b><span>{station.utilization_percent}% in use</span></div>{station.is_sample&&<small className="sample-tag">Sample station · {station.sample_label}</small>}</button>
      </article>)}</div>}</section>
      <section className="stations-map-section"><div className="section-heading"><div><h2>Station map</h2><span>OpenStreetMap · approximate distance</span></div></div><StationMap stations={stations}/><div className="map-legend"><span><i className="legend-green"/>Bicycles available</span><span><i className="legend-orange"/>No available bicycles</span></div></section>
    </div>
    {selected && <section className="pickup-panel"><div className="pickup-heading"><div><span className="eyebrow">SELECTED PICKUP</span><h2>{selected.name}</h2><span>{selected.address}</span></div><button className="icon-button" onClick={()=>setSelected(null)} aria-label="Close pickup selection"><X size={17}/></button></div>
      {!selected.available_count ? <div className="recommendation-box"><b>No bicycles available at this station right now.</b><span>Nearby stations with available bicycles:</span>{recommendations.length ? recommendations.map((station)=><button key={station.id} className="recommendation-row" onClick={()=>choosePickup(station)}><MapPin size={15}/><span><b>{station.name}</b><small>{station.available_count} available · {prettyDistance(station.distance_m)}</small></span></button>) : <p>No nearby available station was found within 5 km. Try another location or check again later.</p>}</div> : <div className="booking-selects"><label>Available platform bicycle<select value={bicycleId} onChange={e=>setBicycleId(e.target.value)}><option value="">Choose a bicycle</option>{bicycles.map((bike)=><option key={bike.id} value={bike.id}>{bike.name}{bike.serial_number?` · ${bike.serial_number}`:''}</option>)}</select></label><label>Return station<select value={returnStationId} onChange={e=>setReturnStationId(e.target.value)}>{stationCatalog.filter((station)=>station.is_active).map((station)=><option key={station.id} value={station.id}>{station.name} · {station.available_count} available · {station.assigned_count}/{station.capacity} assigned</option>)}</select></label><button disabled={!bicycleId||!returnStationId||busy} className="primary-button" onClick={reserve}>{busy?'Reserving…':'Reserve bicycle'} <Bike size={16}/></button><small>Availability is rechecked when you reserve. Stations with no return capacity will be rejected.</small></div>}
    </section>}
  </main>;
}

const blankStation = { name:'', address:'', latitude:'', longitude:'', capacity:20, targetInventory:0 };

export function ManagerStationsPage() {
  const [stations,setStations]=useState([]); const [editing,setEditing]=useState(null); const [form,setForm]=useState(blankStation);
  const [query,setQuery]=useState(''); const [showForm,setShowForm]=useState(false); const [loading,setLoading]=useState(true); const [busy,setBusy]=useState(false); const [error,setError]=useState(''); const [message,setMessage]=useState(''); const [bikeForms,setBikeForms]=useState({});
  const load=useCallback(async()=>{setLoading(true);setError('');try{const params=new URLSearchParams();if(query.trim())params.set('q',query.trim());const result=await api(`/manager/stations?${params}`);setStations(result.stations);}catch(e){setError(e.message);}finally{setLoading(false);}},[query]);
  useEffect(()=>{load();},[load]);
  function startEdit(station){setEditing(station.id);setForm({name:station.name,address:station.address,latitude:station.latitude,longitude:station.longitude,capacity:station.capacity,targetInventory:station.target_inventory});setShowForm(true);setError('');}
  function startNew(){setEditing(null);setForm(blankStation);setShowForm(true);setError('');}
  function setCoord(coords){setForm(current=>({...current,...coords}));}
  async function saveStation(event){event.preventDefault();setBusy(true);setError('');setMessage('');try{const payload={...form,latitude:Number(form.latitude),longitude:Number(form.longitude),capacity:Number(form.capacity),targetInventory:Number(form.targetInventory)};await api(editing?`/manager/stations/${editing}`:'/manager/stations',{method:editing?'PUT':'POST',body:JSON.stringify(payload)});setShowForm(false);setMessage(editing?'Station updated.':'Station added.');await load();}catch(e){setError(e.message);}finally{setBusy(false);}}
  async function toggle(station){setError('');try{await api(`/manager/stations/${station.id}/status`,{method:'PATCH',body:JSON.stringify({isActive:!station.is_active})});setMessage(station.is_active?'Station deactivated. It will no longer accept reservations.':'Station activated.');await load();}catch(e){setError(e.message);}}
  async function addBike(station){const values=bikeForms[station.id]||{name:'',serialNumber:''};if(!values.name.trim()){setError('Enter a bicycle name before adding it.');return;}setError('');try{await api(`/manager/stations/${station.id}/bicycles`,{method:'POST',body:JSON.stringify(values)});setBikeForms(current=>({...current,[station.id]:{name:'',serialNumber:''}}));setMessage(`Platform bicycle added to ${station.name}.`);await load();}catch(e){setError(e.message);}}
  const summary=useMemo(()=>stations.reduce((totals,s)=>({capacity:totals.capacity+s.capacity,assigned:totals.assigned+s.assigned_count,available:totals.available+s.available_count,shortages:totals.shortages+(s.shortage_count>0?1:0),surpluses:totals.surpluses+(s.surplus_count>0?1:0)}),{capacity:0,assigned:0,available:0,shortages:0,surpluses:0}),[stations]);

  return <main className="stations-page manager-stations-page"><header className="stations-header manager-stations-header"><Link className="stations-back" to="/manager/dashboard"><ArrowLeft size={16}/> Manager dashboard</Link><div><span className="eyebrow">FLEET OPERATIONS</span><h1>Station management</h1><p>Manage physical stations, platform fleet inventory, demand, and utilization.</p></div><button className="primary-button" onClick={startNew}><Plus size={17}/> Add station</button></header>
    {error&&<div className="station-alert" role="alert"><CircleAlert size={16}/>{error}<button onClick={()=>setError('')} aria-label="Dismiss"><X size={15}/></button></div>}{message&&<div className="station-success">{message}<button onClick={()=>setMessage('')} aria-label="Dismiss"><X size={15}/></button></div>}
    {showForm&&<div className="station-modal-backdrop" onMouseDown={(event)=>{if(event.target===event.currentTarget)setShowForm(false);}}><section className="station-modal"><div className="section-heading"><div><span className="eyebrow">{editing?'EDIT STATION':'NEW STATION'}</span><h2>{editing?'Station details':'Add bicycle station'}</h2></div><button className="icon-button" onClick={()=>setShowForm(false)} aria-label="Close"><X size={17}/></button></div><form onSubmit={saveStation} className="station-form"><label>Station name<input required minLength={2} maxLength={120} value={form.name} onChange={e=>setForm({...form,name:e.target.value})} placeholder="Central Park North"/></label><label>Address<input required minLength={3} maxLength={300} value={form.address} onChange={e=>setForm({...form,address:e.target.value})} placeholder="Street, neighbourhood, city"/></label><div className="station-form-row"><label>Latitude<input type="number" required step="any" min="-90" max="90" value={form.latitude} onChange={e=>setForm({...form,latitude:e.target.value})}/></label><label>Longitude<input type="number" required step="any" min="-180" max="180" value={form.longitude} onChange={e=>setForm({...form,longitude:e.target.value})}/></label></div><div className="station-form-row"><label>Maximum capacity<input type="number" required min="1" max="10000" value={form.capacity} onChange={e=>setForm({...form,capacity:e.target.value})}/></label><label>Target available bikes<input type="number" required min="0" max={form.capacity||10000} value={form.targetInventory} onChange={e=>setForm({...form,targetInventory:e.target.value})}/></label></div><div className="station-pick-hint"><MapPin size={15}/> Click the map to set station coordinates.</div><StationMap stations={editing?stations.filter(s=>s.id===editing):[]} onPickCoordinates={setCoord} className="station-form-map"/><div className="station-form-actions"><button type="button" className="secondary-button" onClick={()=>setShowForm(false)}>Cancel</button><button disabled={busy} className="primary-button">{busy?'Saving…':editing?'Save changes':'Create station'}</button></div></form></section></div>}
    <section className="manager-station-kpis"><div><span>Stations</span><b>{loading?'—':stations.length}</b><small>active and inactive</small></div><div><span>Platform bicycles assigned</span><b>{loading?'—':summary.assigned}</b><small>{loading?'':`${summary.available} currently available`}</small></div><div><span>Fleet utilization</span><b>{loading||!summary.capacity?'—':`${Math.round(summary.assigned/summary.capacity*100)}%`}</b><small>assigned bicycles / total capacity</small></div><div><span>Demand balance</span><b>{loading?'—':`${summary.shortages} / ${summary.surpluses}`}</b><small>stations short / in surplus</small></div></section>
    <section className="manager-map-card"><div className="section-heading"><div><h2>Station map</h2><span>Station markers show current available bicycle counts · OpenStreetMap</span></div></div><StationMap stations={stations}/></section>
    <section className="manager-station-list"><div className="section-heading"><div><h2>Station inventory and activity</h2><span>Counts are calculated from current platform bicycle and booking records.</span></div><form onSubmit={e=>{e.preventDefault();load();}} className="manager-station-search"><Search size={15}/><input aria-label="Search stations" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search stations"/><button>Search</button></form></div>
      {loading?<div className="station-empty">Loading live station records…</div>:!stations.length?<div className="station-empty">No stations have been created yet. Add the first station to begin managing the fleet.</div>:<div className="manager-station-cards">{stations.map(station=><article className="manager-station-card" key={station.id}><div className="manager-station-top"><div><div className="manager-station-title"><h3>{station.name}</h3><span className={`status-pill ${station.is_active?'active':'inactive'}`}>{station.is_active?'Active':'Inactive'}</span>{station.is_sample&&<span className="sample-tag">Sample · {station.sample_label}</span>}</div><p>{station.address}</p><small>{station.latitude.toFixed(5)}, {station.longitude.toFixed(5)}</small></div><div className="station-actions"><button className="secondary-button" onClick={()=>startEdit(station)}>Edit</button><button className="secondary-button" onClick={()=>toggle(station)}>{station.is_active?'Deactivate':'Activate'}</button></div></div><StationCounts station={station} manager/><div className="manager-station-metrics"><div><span>Utilization</span><b>{station.utilization_percent}%</b><div className="utilization-track"><i style={{width:`${Math.min(station.utilization_percent,100)}%`}}/></div></div><div><span>Booking activity</span><b>{station.bookings_last_7_days} <small>last 7 days</small></b></div><div><span>Supply balance</span><b className={station.shortage_count?'metric-shortage':station.surplus_count?'metric-surplus':''}>{station.shortage_count?`${station.shortage_count} below target`:station.surplus_count?`${station.surplus_count} above target`:'At target'}</b></div></div><details className="add-fleet-details"><summary><Plus size={15}/> Add platform bicycle to this station</summary><div className="add-fleet-row"><input aria-label="Bicycle name" placeholder="Bicycle name" value={(bikeForms[station.id]||{}).name||''} onChange={e=>setBikeForms({...bikeForms,[station.id]:{...(bikeForms[station.id]||{}),name:e.target.value}})}/><input aria-label="Optional bicycle serial number" placeholder="Serial number (optional)" value={(bikeForms[station.id]||{}).serialNumber||''} onChange={e=>setBikeForms({...bikeForms,[station.id]:{...(bikeForms[station.id]||{}),serialNumber:e.target.value}})}/><button className="primary-button" onClick={()=>addBike(station)}>Add bicycle</button></div><small>Only platform-owned bicycles can be assigned here. Capacity is checked in the database.</small></details></article>)}</div>}
    </section>
  </main>;
}
