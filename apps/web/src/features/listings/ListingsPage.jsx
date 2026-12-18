import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ArrowLeft from 'lucide-react/dist/esm/icons/arrow-left.js';
import Bike from 'lucide-react/dist/esm/icons/bike.js';
import Check from 'lucide-react/dist/esm/icons/check.js';
import CircleAlert from 'lucide-react/dist/esm/icons/circle-alert.js';
import Edit3 from 'lucide-react/dist/esm/icons/square-pen.js';
import Pause from 'lucide-react/dist/esm/icons/pause.js';
import Play from 'lucide-react/dist/esm/icons/play.js';
import Plus from 'lucide-react/dist/esm/icons/plus.js';
import RefreshCw from 'lucide-react/dist/esm/icons/refresh-cw.js';
import X from 'lucide-react/dist/esm/icons/x.js';
import { api } from '../../lib/api.js';

export function UserListingsPage({ embedded = false }) {
  const [listings, setListings] = useState([]);
  const [bicycles, setBicycles] = useState([]);
  const [earnings, setEarnings] = useState(null);
  const [requests, setRequests] = useState([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedBicycle, setSelectedBicycle] = useState('');
  const [editingListing, setEditingListing] = useState(null);
  const [editForm, setEditForm] = useState({ hourlyPrice: '', dailyPrice: '', pickupLocation: '', rentalConditions: '' });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [listingsData, bikesData, earningsData, requestsData] = await Promise.all([
        api('/user/listings'),
        api('/user/bicycles'),
        api('/user/listings/earnings'),
        api('/user/listings/requests')
      ]);
      setListings(listingsData.listings || []);
      setBicycles(bikesData.bicycles || []);
      setEarnings(earningsData.earnings || null);
      setRequests(requestsData.requests || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function createListing(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api('/user/listings', { method: 'POST', body: JSON.stringify({ bicycleId: selectedBicycle }) });
      setMessage('Bicycle submitted for approval. A manager will review it shortly.');
      setShowAddForm(false);
      setSelectedBicycle('');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function startEdit(l) {
    setEditingListing(l);
    setEditForm({
      hourlyPrice: l.hourly_price ?? '',
      dailyPrice: l.daily_price ?? '',
      pickupLocation: l.pickup_location || '',
      rentalConditions: l.rental_conditions || ''
    });
  }

  async function saveListingEdit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/user/listings/${editingListing.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          hourlyPrice: editForm.hourlyPrice !== '' ? Number(editForm.hourlyPrice) : undefined,
          dailyPrice: editForm.dailyPrice !== '' ? Number(editForm.dailyPrice) : undefined,
          pickupLocation: editForm.pickupLocation,
          rentalConditions: editForm.rentalConditions
        })
      });
      setEditingListing(null);
      setMessage('Listing updated.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function togglePause(l) {
    setBusy(true);
    setError('');
    try {
      const nextStatus = l.status === 'paused' ? 'active' : 'paused';
      await api(`/user/listings/${l.id}`, { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) });
      setMessage(nextStatus === 'paused' ? 'Listing paused.' : 'Listing resumed.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function respondRequest(bookingId, accept) {
    setBusy(true);
    setError('');
    try {
      await api(`/bookings/${bookingId}/respond`, { method: 'POST', body: JSON.stringify({ accept }) });
      setMessage(accept ? 'Rental request accepted! Renter has received the unlock code.' : 'Rental request declined.');
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteListing(id) {
    setBusy(true);
    setError('');
    try {
      await api(`/user/listings/${id}`, { method: 'DELETE' });
      setMessage('Listing deleted.');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const availableBicycles = bicycles.filter((b) => !listings.some((l) => l.bicycle_id === b.id));
  const pendingRequests = requests.filter((r) => r.status === 'pending_approval');

  return (
    <section className={embedded ? 'space-y-5' : 'stations-page'}>
      {!embedded && (
        <header className="stations-header">
          <Link className="stations-back" to="/dashboard"><ArrowLeft size={16} /> Dashboard</Link>
          <div>
            <span className="eyebrow">MY LISTINGS</span>
            <h1>Manage your bicycle rentals</h1>
            <p>Track listing approvals, manage rental requests, and monitor your earnings.</p>
          </div>
        </header>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="eyebrow">PEER-TO-PEER RENTALS</span>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#122b3a]">My listings & earnings</h2>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="icon-button" onClick={load} title="Refresh"><RefreshCw size={16} /></button>
          <button type="button" className="primary-button !h-10 !text-xs" onClick={() => setShowAddForm(true)}>
            <Plus size={16} /> New listing
          </button>
        </div>
      </div>

      {error && <div className="station-alert" role="alert"><CircleAlert size={16} />{error}</div>}
      {message && <div className="station-success">{message}</div>}

      {earnings && (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[#e2e9e5] bg-white p-4">
            <span className="text-[11px] font-semibold text-[#73838a]">Total Listings</span>
            <b className="mt-1 block text-2xl font-bold text-[#122b3a]">{earnings.total_listings}</b>
            <small className="text-[10px] text-[#8a9995]">submitted bikes</small>
          </div>
          <div className="rounded-xl border border-[#e2e9e5] bg-white p-4">
            <span className="text-[11px] font-semibold text-[#73838a]">Active Listings</span>
            <b className="mt-1 block text-2xl font-bold text-[#26784f]">{earnings.active_listings}</b>
            <small className="text-[10px] text-[#8a9995]">discoverable by renters</small>
          </div>
          <div className="rounded-xl border border-[#e2e9e5] bg-white p-4">
            <span className="text-[11px] font-semibold text-[#73838a]">Pending Approval</span>
            <b className="mt-1 block text-2xl font-bold text-[#b85b3c]">{earnings.pending_listings}</b>
            <small className="text-[10px] text-[#8a9995]">awaiting manager review</small>
          </div>
          <div className="rounded-xl border border-[#e2e9e5] bg-white p-4">
            <span className="text-[11px] font-semibold text-[#73838a]">Net Earnings</span>
            <b className="mt-1 block text-2xl font-bold text-[#122b3a]">${Number(earnings.total_earnings || 0).toFixed(2)}</b>
            <small className="text-[10px] text-[#8a9995]">from {earnings.total_rentals} completed rentals</small>
          </div>
        </section>
      )}

      {/* Incoming Rental Requests */}
      <section className="rounded-2xl border border-[#dce8e0] bg-white p-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[#122b3a]">Incoming Rental Requests ({pendingRequests.length})</h3>
            <p className="text-xs text-[#6d7f7c]">Accept or decline peer-to-peer booking requests from other VeloCity members.</p>
          </div>
        </div>
        {!requests.length ? (
          <p className="mt-3 text-xs text-[#7b8c87]">No rental requests received yet.</p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {requests.map((req) => (
              <div key={req.booking_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e7ece9] bg-[#fafbfa] p-3.5">
                <div>
                  <div className="flex items-center gap-2">
                    <strong className="text-xs text-[#122b3a]">{req.bicycle_name}</strong>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      req.status === 'pending_approval' ? 'bg-[#fff4e5] text-[#9a5b13]' :
                      req.status === 'reserved' || req.status === 'in_ride' ? 'bg-[#e8f4ec] text-[#26784f]' :
                      'bg-[#f1f4f2] text-[#617775]'
                    }`}>{req.status.replace('_', ' ')}</span>
                  </div>
                  <p className="mt-1 text-xs text-[#5c6d70]">
                    Renter: <strong>{req.renter_name}</strong> ({req.renter_phone}) · Est. {req.estimated_duration_minutes} min · ${Number(req.estimated_fare || 0).toFixed(2)}
                  </p>
                  {req.pickup_notes && <p className="mt-0.5 text-[11px] italic text-[#6d7f7c]">“{req.pickup_notes}”</p>}
                  {req.qr_token && <p className="mt-0.5 text-[11px] font-semibold text-[#26784f]">Handover QR token: {req.qr_token}</p>}
                </div>
                {req.status === 'pending_approval' && (
                  <div className="flex gap-2">
                    <button type="button" disabled={busy} onClick={() => respondRequest(req.booking_id, true)} className="primary-button !h-8 !px-3 !text-xs">
                      <Check size={14} /> Accept
                    </button>
                    <button type="button" disabled={busy} onClick={() => respondRequest(req.booking_id, false)} className="secondary-button !h-8 !px-3 !text-xs">
                      <X size={14} /> Decline
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Listings list */}
      <section className="rounded-2xl border border-[#dce8e0] bg-white p-5">
        <h3 className="text-base font-bold text-[#122b3a]">My listings ({listings.length})</h3>
        {loading ? (
          <div className="mt-3 text-xs text-[#73838a]">Loading listings...</div>
        ) : !listings.length ? (
          <div className="mt-3 rounded-xl border border-dashed border-[#dce5e0] p-6 text-center text-xs text-[#73838a]">
            You have no listings yet. Add a personal bicycle first, then submit it for approval.
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            {listings.map((l) => (
              <article className="rounded-xl border border-[#e2e9e5] p-4" key={l.id}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="station-marker"><Bike size={17} /></span>
                    <div>
                      <h4 className="text-sm font-bold text-[#122b3a]">{l.bicycle_name}</h4>
                      <span className="text-xs text-[#6d7f7c]">{l.brand || 'No brand'} · {l.model || 'Model N/A'}</span>
                    </div>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${
                    ['approved', 'active'].includes(l.status) ? 'bg-[#e8f4ec] text-[#26784f]' :
                    l.status === 'pending' ? 'bg-[#fff4e5] text-[#9a5b13]' :
                    l.status === 'paused' ? 'bg-[#eef2ff] text-[#3730a3]' :
                    'bg-[#fff0ed] text-[#a34231]'
                  }`}>{l.status}</span>
                </div>

                {l.rejection_reason && (
                  <p className="mt-2 rounded-lg bg-[#fff0ed] p-2 text-xs text-[#a34231]">
                    Rejection reason: {l.rejection_reason}
                  </p>
                )}

                <div className="mt-3 text-xs text-[#526861]">
                  <div>Hourly: <strong>${l.hourly_price ?? 0}</strong> · Daily: <strong>${l.daily_price ?? 0}</strong></div>
                  <div className="mt-0.5 truncate">Pickup: {l.pickup_location}</div>
                  <div className="mt-0.5">Rentals: {l.total_rentals} · Earned: ${Number(l.total_earnings || 0).toFixed(2)}</div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="secondary-button !h-8 !px-3 !text-xs" onClick={() => startEdit(l)} disabled={busy}>
                    <Edit3 size={13} /> Edit
                  </button>
                  {['approved', 'active', 'paused'].includes(l.status) && (
                    <button type="button" className="secondary-button !h-8 !px-3 !text-xs" onClick={() => togglePause(l)} disabled={busy}>
                      {l.status === 'paused' ? <><Play size={13} /> Resume</> : <><Pause size={13} /> Pause</>}
                    </button>
                  )}
                  <button type="button" className="text-xs font-semibold text-[#a34231] hover:underline px-2" onClick={() => deleteListing(l.id)} disabled={busy}>
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {showAddForm && (
        <div className="station-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowAddForm(false); }}>
          <section className="station-modal">
            <div className="section-heading">
              <div><span className="eyebrow">NEW LISTING</span><h2>Submit bicycle for approval</h2></div>
              <button type="button" className="icon-button" onClick={() => setShowAddForm(false)} aria-label="Close"><X size={17} /></button>
            </div>
            <form className="station-form" onSubmit={createListing}>
              <label>Select bicycle
                <select className="h-[39px] rounded-lg border border-[#dce5e0] px-2.5 text-xs" value={selectedBicycle} onChange={(e) => setSelectedBicycle(e.target.value)} required>
                  <option value="">Choose a bicycle</option>
                  {availableBicycles.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} · {b.brand || 'No brand'} · ${b.hourly_price ?? 0}/hr</option>
                  ))}
                </select>
              </label>
              {!availableBicycles.length && (
                <p className="text-xs text-[#a34231]">All your bicycles are already listed. Add a personal bicycle under “Give on Rent” first.</p>
              )}
              <div className="station-form-actions">
                <button type="button" className="secondary-button" onClick={() => setShowAddForm(false)}>Cancel</button>
                <button type="submit" className="primary-button" disabled={busy || !selectedBicycle}>{busy ? 'Submitting...' : 'Submit for approval'}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {editingListing && (
        <div className="station-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setEditingListing(null); }}>
          <section className="station-modal">
            <div className="section-heading">
              <div><span className="eyebrow">EDIT LISTING</span><h2>{editingListing.bicycle_name}</h2></div>
              <button type="button" className="icon-button" onClick={() => setEditingListing(null)} aria-label="Close"><X size={17} /></button>
            </div>
            <form className="station-form" onSubmit={saveListingEdit}>
              <div className="station-form-row">
                <label>Hourly price ($)<input type="number" min="0" step="0.01" value={editForm.hourlyPrice} onChange={(e) => setEditForm({ ...editForm, hourlyPrice: e.target.value })} /></label>
                <label>Daily price ($)<input type="number" min="0" step="0.01" value={editForm.dailyPrice} onChange={(e) => setEditForm({ ...editForm, dailyPrice: e.target.value })} /></label>
              </div>
              <label>Pickup location<input required minLength={3} maxLength={500} value={editForm.pickupLocation} onChange={(e) => setEditForm({ ...editForm, pickupLocation: e.target.value })} /></label>
              <label>Rental conditions<textarea className="rounded-lg border border-[#dce5e0] p-2.5 text-xs" rows={3} value={editForm.rentalConditions} onChange={(e) => setEditForm({ ...editForm, rentalConditions: e.target.value })} /></label>
              <div className="station-form-actions">
                <button type="button" className="secondary-button" onClick={() => setEditingListing(null)}>Cancel</button>
                <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving...' : 'Save changes'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
