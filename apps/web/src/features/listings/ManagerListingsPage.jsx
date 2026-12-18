import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ArrowLeft from 'lucide-react/dist/esm/icons/arrow-left.js';
import Bike from 'lucide-react/dist/esm/icons/bike.js';
import Check from 'lucide-react/dist/esm/icons/check.js';
import CircleAlert from 'lucide-react/dist/esm/icons/circle-alert.js';
import RefreshCw from 'lucide-react/dist/esm/icons/refresh-cw.js';
import X from 'lucide-react/dist/esm/icons/x.js';
import { api } from '../../lib/api.js';

export function ManagerListingsPage({ embedded = false }) {
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [rejectModalId, setRejectModalId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api('/manager/listings');
      setListings(result.listings || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function approveListing(id) {
    setBusy(true);
    setError('');
    try {
      await api(`/manager/listings/${id}/approve`, { method: 'POST', body: JSON.stringify({ reject: false }) });
      setMessage('Listing approved and published for discovery.');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmReject(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/manager/listings/${rejectModalId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ reject: true, rejectionReason: rejectReason || 'Does not meet listing criteria' })
      });
      setRejectModalId(null);
      setRejectReason('');
      setMessage('Listing rejected.');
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
      await api(`/manager/listings/${id}`, { method: 'DELETE' });
      setMessage('Listing removed.');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const pendingListings = listings.filter((l) => l.status === 'pending');
  const otherListings = listings.filter((l) => l.status !== 'pending');

  return (
    <main className={embedded ? 'space-y-5' : 'stations-page'}>
      {!embedded && (
        <header className="stations-header">
          <Link className="stations-back" to="/manager/dashboard"><ArrowLeft size={16} /> Dashboard</Link>
          <div>
            <span className="eyebrow">LISTINGS APPROVAL</span>
            <h1>User bicycle listings</h1>
            <p>Review, approve, or reject peer-to-peer bicycle rental listings.</p>
          </div>
        </header>
      )}

      {error && <div className="station-alert" role="alert"><CircleAlert size={16} />{error}</div>}
      {message && <div className="station-success">{message}</div>}

      <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
        <div className="section-heading">
          <div>
            <h2>Pending approval ({pendingListings.length})</h2>
            <span>Waiting for manager review</span>
          </div>
          <button type="button" className="icon-button" onClick={load} title="Refresh"><RefreshCw size={16} /></button>
        </div>

        {loading ? (
          <div className="station-empty">Loading listings...</div>
        ) : !pendingListings.length ? (
          <div className="station-empty">No pending listings waiting for review.</div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {pendingListings.map((l) => (
              <article className="rounded-xl border border-[#e2e9e5] p-4" key={l.id}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="station-marker"><Bike size={17} /></span>
                    <div>
                      <h3 className="text-sm font-bold text-[#122b3a]">{l.bicycle_name}</h3>
                      <span className="text-xs text-[#6d7f7c]">{l.brand || 'No brand'} · {l.model || 'N/A'} · {l.bicycle_type || 'city'}</span>
                    </div>
                  </div>
                  <span className="rounded-full bg-[#fff4e5] px-2.5 py-1 text-[10px] font-bold uppercase text-[#9a5b13]">Pending</span>
                </div>
                <div className="mt-3 text-xs text-[#526861]">
                  <div>Owner: <strong>{l.owner_name}</strong> ({l.owner_phone})</div>
                  <div>Hourly: ${l.hourly_price ?? 0} · Daily: ${l.daily_price ?? 0}</div>
                  <div className="truncate">Pickup: {l.pickup_location}</div>
                </div>
                <div className="mt-3 flex gap-2">
                  <button type="button" className="primary-button !h-8 !px-3 !text-xs" disabled={busy} onClick={() => approveListing(l.id)}>
                    <Check size={14} /> Approve
                  </button>
                  <button type="button" className="secondary-button !h-8 !px-3 !text-xs" disabled={busy} onClick={() => { setRejectModalId(l.id); setRejectReason(''); }}>
                    <X size={14} /> Reject
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
        <div className="section-heading">
          <div>
            <h2>Reviewed listings ({otherListings.length})</h2>
            <span>Approved, active, paused, and rejected listings</span>
          </div>
        </div>
        {!otherListings.length ? (
          <div className="station-empty">No reviewed listings yet.</div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {otherListings.map((l) => (
              <article className="rounded-xl border border-[#e2e9e5] p-4" key={l.id}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="station-marker"><Bike size={17} /></span>
                    <div>
                      <h3 className="text-sm font-bold text-[#122b3a]">{l.bicycle_name}</h3>
                      <span className="text-xs text-[#6d7f7c]">Owner: {l.owner_name}</span>
                    </div>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${
                    ['approved', 'active'].includes(l.status) ? 'bg-[#e8f4ec] text-[#26784f]' :
                    l.status === 'paused' ? 'bg-[#eef2ff] text-[#3730a3]' :
                    'bg-[#fff0ed] text-[#a34231]'
                  }`}>{l.status}</span>
                </div>
                <div className="mt-2 text-xs text-[#526861]">
                  Rentals: {l.total_rentals} · Earnings: ${Number(l.total_earnings || 0).toFixed(2)}
                </div>
                {l.rejection_reason && <p className="mt-1 text-xs text-[#a34231]">Reason: {l.rejection_reason}</p>}
                <div className="mt-3">
                  <button type="button" className="secondary-button !h-8 !px-3 !text-xs" disabled={busy} onClick={() => deleteListing(l.id)}>
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {rejectModalId && (
        <div className="station-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setRejectModalId(null); }}>
          <section className="station-modal">
            <div className="section-heading">
              <div><span className="eyebrow">REJECT LISTING</span><h2>Provide rejection reason</h2></div>
              <button type="button" className="icon-button" onClick={() => setRejectModalId(null)}><X size={17} /></button>
            </div>
            <form className="station-form" onSubmit={confirmReject}>
              <label>Rejection reason (visible to owner)
                <textarea className="rounded-lg border border-[#dce5e0] p-2.5 text-xs" rows={3} required value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Incomplete pricing or unclear pickup address..." />
              </label>
              <div className="station-form-actions">
                <button type="button" className="secondary-button" onClick={() => setRejectModalId(null)}>Cancel</button>
                <button type="submit" className="primary-button" disabled={busy}>Confirm rejection</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
