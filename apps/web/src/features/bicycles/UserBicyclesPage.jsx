import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ArrowLeft from 'lucide-react/dist/esm/icons/arrow-left.js';
import Bike from 'lucide-react/dist/esm/icons/bike.js';
import CircleAlert from 'lucide-react/dist/esm/icons/circle-alert.js';
import Edit3 from 'lucide-react/dist/esm/icons/square-pen.js';
import Plus from 'lucide-react/dist/esm/icons/plus.js';
import RefreshCw from 'lucide-react/dist/esm/icons/refresh-cw.js';
import Trash2 from 'lucide-react/dist/esm/icons/trash-2.js';
import Upload from 'lucide-react/dist/esm/icons/upload.js';
import X from 'lucide-react/dist/esm/icons/x.js';
import { api, uploadImages } from '../../lib/api.js';

const blankBike = {
  name: '',
  brand: '',
  model: '',
  bicycleType: 'city',
  description: '',
  condition: 'good',
  hourlyPrice: '',
  dailyPrice: '',
  pickupLocation: '',
  rentalConditions: '',
  images: []
};

export function UserBicyclesPage({ embedded = false, onNavigateToListings }) {
  const [bicycles, setBicycles] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(blankBike);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api('/user/bicycles');
      setBicycles(result.bicycles || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function openNew() {
    setEditingId(null);
    setForm(blankBike);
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
      hourlyPrice: bike.hourly_price ?? '',
      dailyPrice: bike.daily_price ?? '',
      pickupLocation: bike.pickup_location || '',
      rentalConditions: bike.rental_conditions || '',
      images: Array.isArray(bike.images) ? bike.images : []
    });
    setShowForm(true);
    setError('');
  }

  async function handleFileUpload(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploading(true);
    setError('');
    try {
      const uploaded = await uploadImages(files);
      setForm((prev) => ({
        ...prev,
        images: [...prev.images, ...uploaded.map((f) => f.url)].slice(0, 4)
      }));
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function saveBicycle(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const payload = {
        ...form,
        hourlyPrice: form.hourlyPrice !== '' ? Number(form.hourlyPrice) : null,
        dailyPrice: form.dailyPrice !== '' ? Number(form.dailyPrice) : null
      };
      if (editingId) {
        await api(`/user/bicycles/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) });
        setMessage('Bicycle updated successfully.');
      } else {
        await api('/user/bicycles', { method: 'POST', body: JSON.stringify(payload) });
        setMessage('Bicycle added! You can now submit it as a peer-to-peer listing.');
      }
      setShowForm(false);
      setEditingId(null);
      setForm(blankBike);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitListingDirect(bicycleId) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await api('/user/listings', { method: 'POST', body: JSON.stringify({ bicycleId }) });
      setMessage('Bicycle submitted for manager approval!');
      await load();
      onNavigateToListings?.();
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
      await api(`/user/bicycles/${id}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setMessage('Bicycle removed.');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={embedded ? 'space-y-5' : 'stations-page'}>
      {!embedded && (
        <header className="stations-header">
          <Link className="stations-back" to="/dashboard"><ArrowLeft size={16} /> Dashboard</Link>
          <div>
            <span className="eyebrow">GIVE ON RENT</span>
            <h1>Your personal bicycles</h1>
            <p>Register personal bicycles, upload photos, and list them for peer-to-peer rentals.</p>
          </div>
        </header>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="eyebrow">PEER-TO-PEER GARAGE</span>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#122b3a]">My personal bicycles</h2>
          <p className="text-xs text-[#617775]">Add your bicycle details and photos, then submit a listing for manager approval.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="icon-button" onClick={load} title="Refresh"><RefreshCw size={16} /></button>
          <button type="button" className="primary-button !h-10 !text-xs" onClick={openNew}>
            <Plus size={16} /> Add bicycle
          </button>
        </div>
      </div>

      {error && <div className="station-alert" role="alert"><CircleAlert size={16} />{error}</div>}
      {message && <div className="station-success">{message}</div>}

      {loading ? (
        <div className="station-empty">Loading your bicycles...</div>
      ) : !bicycles.length ? (
        <div className="station-empty">
          You have not added any personal bicycles yet. Click <strong>Add bicycle</strong> above to register your bike and start earning.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {bicycles.map((b) => (
            <article className="rounded-2xl border border-[#e2e9e5] bg-white p-5 shadow-xs" key={b.id}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="station-marker"><Bike size={18} /></span>
                  <div>
                    <h3 className="text-sm font-bold text-[#122b3a]">{b.name}</h3>
                    <span className="text-xs text-[#6d7f7c]">
                      {[b.brand || 'No brand', b.model || 'Model N/A', b.bicycle_type || 'city'].join(' · ')}
                    </span>
                  </div>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${
                  b.status === 'available' ? 'bg-[#e8f4ec] text-[#26784f]' : 'bg-[#fff4e5] text-[#9a5b13]'
                }`}>
                  {b.status.replace('_', ' ')}
                </span>
              </div>

              {Array.isArray(b.images) && b.images.length > 0 && (
                <div className="mt-3 flex gap-2 overflow-x-auto">
                  {b.images.map((url, idx) => (
                    <img key={idx} src={url} alt={b.name} className="h-20 w-28 rounded-lg border border-[#e7ece9] object-cover" />
                  ))}
                </div>
              )}

              <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-[#f7f8f6] p-3 text-xs">
                <div>
                  <span className="text-[10px] text-[#788985]">Pricing</span>
                  <div className="font-bold text-[#122b3a]">${b.hourly_price ?? 0}/hr · ${b.daily_price ?? 0}/day</div>
                </div>
                <div>
                  <span className="text-[10px] text-[#788985]">Pickup Location</span>
                  <div className="truncate font-semibold text-[#122b3a]">{b.pickup_location || 'Not set'}</div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="secondary-button !h-8 !px-3 !text-xs" onClick={() => openEdit(b)} disabled={busy}>
                    <Edit3 size={13} /> Edit
                  </button>
                  {!b.listing_id ? (
                    <button type="button" className="primary-button !h-8 !px-3 !text-xs" onClick={() => submitListingDirect(b.id)} disabled={busy}>
                      List for rent
                    </button>
                  ) : (
                    <span className="inline-flex items-center rounded-lg bg-[#eef5f0] px-2.5 py-1 text-[11px] font-semibold text-[#26784f]">
                      Listing: {b.listing_status}
                    </span>
                  )}
                </div>

                {confirmDeleteId === b.id ? (
                  <div className="flex items-center gap-1.5">
                    <button type="button" className="rounded-lg bg-[#a34231] px-2.5 py-1 text-[11px] font-bold text-white" onClick={() => deleteBicycle(b.id)} disabled={busy}>
                      Confirm delete
                    </button>
                    <button type="button" className="text-xs text-[#617775]" onClick={() => setConfirmDeleteId(null)}>Cancel</button>
                  </div>
                ) : (
                  <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-[#a34231] hover:underline" onClick={() => setConfirmDeleteId(b.id)}>
                    <Trash2 size={13} /> Delete
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {showForm && (
        <div className="station-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowForm(false); }}>
          <section className="station-modal">
            <div className="section-heading">
              <div>
                <span className="eyebrow">{editingId ? 'EDIT BICYCLE' : 'NEW BICYCLE'}</span>
                <h2>{editingId ? 'Update bicycle details' : 'Add a personal bicycle'}</h2>
              </div>
              <button type="button" className="icon-button" onClick={() => setShowForm(false)} aria-label="Close"><X size={17} /></button>
            </div>
            <form className="station-form" onSubmit={saveBicycle}>
              <label>Bicycle name<input required minLength={1} maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="City Cruiser 300" /></label>
              <div className="station-form-row">
                <label>Brand<input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="Trek, Giant, Hero..." maxLength={100} /></label>
                <label>Model<input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="FX 2 Disc" maxLength={100} /></label>
              </div>
              <div className="station-form-row">
                <label>Type
                  <select className="h-[39px] rounded-lg border border-[#dce5e0] px-2.5 text-xs" value={form.bicycleType} onChange={(e) => setForm({ ...form, bicycleType: e.target.value })}>
                    <option value="road">Road</option><option value="mountain">Mountain</option><option value="hybrid">Hybrid</option>
                    <option value="city">City</option><option value="electric">Electric</option><option value="folding">Folding</option>
                    <option value="cargo">Cargo</option><option value="other">Other</option>
                  </select>
                </label>
                <label>Condition
                  <select className="h-[39px] rounded-lg border border-[#dce5e0] px-2.5 text-xs" value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })}>
                    <option value="excellent">Excellent</option><option value="good">Good</option>
                    <option value="fair">Fair</option><option value="poor">Poor</option>
                  </select>
                </label>
              </div>
              <div className="station-form-row">
                <label>Hourly price ($)<input required type="number" min="0" step="0.01" value={form.hourlyPrice} onChange={(e) => setForm({ ...form, hourlyPrice: e.target.value })} placeholder="5.00" /></label>
                <label>Daily price ($)<input type="number" min="0" step="0.01" value={form.dailyPrice} onChange={(e) => setForm({ ...form, dailyPrice: e.target.value })} placeholder="25.00" /></label>
              </div>
              <label>Pickup location<input required minLength={3} maxLength={500} value={form.pickupLocation} onChange={(e) => setForm({ ...form, pickupLocation: e.target.value })} placeholder="123 Park Street, Neighbourhood" /></label>
              <label>Rental conditions / rules<input maxLength={2000} value={form.rentalConditions} onChange={(e) => setForm({ ...form, rentalConditions: e.target.value })} placeholder="Valid ID required on handover, helmet provided" /></label>
              <label>Description<textarea className="rounded-lg border border-[#dce5e0] p-2.5 text-xs" rows={3} maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Describe frame size, gears, accessories..." /></label>

              <div>
                <span className="block text-[10px] font-bold text-[#526861]">Photographs (up to 4, JPEG/PNG/WebP)</span>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#dce5e0] bg-[#f7f8f6] px-3 py-2 text-xs font-semibold text-[#24563e] hover:bg-[#edf3ef]">
                    <Upload size={14} /> {uploading ? 'Uploading...' : 'Upload photos'}
                    <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFileUpload} disabled={uploading} />
                  </label>
                  {form.images.map((url, idx) => (
                    <div key={idx} className="relative">
                      <img src={url} alt="Bicycle preview" className="h-12 w-16 rounded-lg border border-[#dce5e0] object-cover" />
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, images: p.images.filter((_, i) => i !== idx) }))}
                        className="absolute -right-1 -top-1 rounded-full bg-[#122b3a] p-0.5 text-white"
                      >
                        <X size={10} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="station-form-actions">
                <button type="button" className="secondary-button" onClick={() => setShowForm(false)}>Cancel</button>
                <button type="submit" className="primary-button" disabled={busy || uploading}>
                  {busy ? 'Saving...' : editingId ? 'Save changes' : 'Add bicycle'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </section>
  );
}
