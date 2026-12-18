import { useEffect, useState } from 'react';
import Bike from 'lucide-react/dist/esm/icons/bike.js';
import Clock from 'lucide-react/dist/esm/icons/clock.js';
import MapPin from 'lucide-react/dist/esm/icons/map-pin.js';
import ShieldCheck from 'lucide-react/dist/esm/icons/shield-check.js';
import X from 'lucide-react/dist/esm/icons/x.js';
import { api } from '../lib/api.js';

export function BikeDetailModal({ bicycle, stations = [], onClose, onBooked }) {
  const isPlatform = bicycle.ownership_type === 'platform';
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [returnStationId, setReturnStationId] = useState(bicycle.station_id || stations[0]?.id || '');
  const [pickupNotes, setPickupNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(true);
  const [quoteError, setQuoteError] = useState('');

  useEffect(() => {
    let active = true;
    setQuote(null);
    setQuoteError('');
    setQuoteLoading(true);
    api('/bookings/quote', {
      method: 'POST',
      body: JSON.stringify({ bicycleId: bicycle.id, estimatedDurationMinutes: durationMinutes })
    }).then((result) => {
      if (active) setQuote(result);
    }).catch((err) => {
      if (active) setQuoteError(err.message);
    }).finally(() => {
      if (active) setQuoteLoading(false);
    });
    return () => { active = false; };
  }, [bicycle.id, durationMinutes]);

  async function confirmBooking(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = isPlatform
        ? {
            bicycleId: bicycle.id,
            pickupStationId: bicycle.station_id,
            returnStationId,
            estimatedDurationMinutes: Number(durationMinutes),
            pickupNotes: pickupNotes || undefined
          }
        : {
            bicycleId: bicycle.id,
            estimatedDurationMinutes: Number(durationMinutes),
            pickupNotes: pickupNotes || undefined
          };
      const result = await api('/bookings', { method: 'POST', body: JSON.stringify(payload) });
      onBooked?.(result.booking);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const images = Array.isArray(bicycle.images) ? bicycle.images : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#122b3a]/60 p-4 backdrop-blur-xs"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#dce5e0] bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
              isPlatform ? 'bg-[#e8f4ec] text-[#26784f]' : 'bg-[#eef2ff] text-[#3730a3]'
            }`}>
              {isPlatform ? 'Platform Fleet' : 'Peer-to-Peer Rental'}
            </span>
            {bicycle.is_sample && (
              <span className="ml-2 inline-flex items-center rounded-full bg-[#fff4dd] px-2.5 py-1 text-[10px] font-bold uppercase text-[#7b5b13]">
                Sample bicycle
              </span>
            )}
            <h2 className="mt-2 text-xl font-bold tracking-tight text-[#122b3a]">{bicycle.name}</h2>
            <p className="text-xs text-[#617775]">
              {[bicycle.brand, bicycle.model, bicycle.bicycle_type, bicycle.condition].filter(Boolean).join(' · ')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#e1e8e3] p-2 text-[#517064] hover:bg-[#f3f6f4]"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {images.length > 0 ? (
          <div className="mt-4 grid grid-cols-2 gap-2">
            {images.slice(0, 4).map((url, idx) => (
              <img
                key={idx}
                src={url}
                alt={bicycle.is_sample ? `${bicycle.name} representative demo photo ${idx + 1}` : `${bicycle.name} ${idx + 1}`}
                className="h-36 w-full rounded-xl border border-[#e7ece9] object-cover"
              />
            ))}
          </div>
        ) : (
          <div className="mt-4 flex h-28 items-center justify-center rounded-xl border border-dashed border-[#dce5e0] bg-[#f7f8f6] text-[#6d827b]">
            <div className="flex items-center gap-2 text-xs">
              <Bike size={18} />
              <span>No photograph uploaded for this bicycle</span>
            </div>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#f7f8f6] p-3.5 text-xs">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#73838a]">Pricing</span>
            <div className="mt-1 font-bold text-[#122b3a]">
              {isPlatform
                ? `${bicycle.currency || 'INR'} ${Number(bicycle.rate_per_km ?? 3).toFixed(2)}/km`
                : `${bicycle.currency || 'INR'} ${Number(bicycle.hourly_price || 0).toFixed(2)}/hr`}
              {!isPlatform && bicycle.daily_price != null ? ` · ${bicycle.currency || 'INR'} ${Number(bicycle.daily_price).toFixed(2)}/day` : ''}
            </div>
            {Number(bicycle.unlock_fee || 0) > 0 && (
              <div className="mt-1 text-[10px] text-[#617775]">
                Unlock fee: {bicycle.currency || 'INR'} {Number(bicycle.unlock_fee).toFixed(2)}
              </div>
            )}
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#73838a]">Pickup Location</span>
            <div className="mt-1 flex items-center gap-1 font-semibold text-[#122b3a]">
              <MapPin size={13} className="shrink-0 text-[#26784f]" />
              <span className="truncate">{bicycle.station_name || bicycle.pickup_location || 'See station details'}</span>
            </div>
          </div>
        </div>

        {bicycle.description && (
          <p className="mt-3 text-xs leading-relaxed text-[#4f6468]">{bicycle.description}</p>
        )}

        {bicycle.rental_conditions && (
          <div className="mt-3 rounded-lg border border-[#e7ece9] bg-[#fafbfa] p-3 text-xs text-[#4f6468]">
            <span className="flex items-center gap-1 font-bold text-[#173341]">
              <ShieldCheck size={14} className="text-[#26784f]" /> Rental Rules & Conditions
            </span>
            <p className="mt-1">{bicycle.rental_conditions}</p>
          </div>
        )}

        <form onSubmit={confirmBooking} className="mt-5 space-y-3 border-t border-[#edf1ee] pt-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-bold text-[#526861]">
              Estimated Duration
              <select
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#dce5e0] bg-white px-3 text-xs text-[#173341]"
              >
                <option value={30}>30 minutes</option>
                <option value={60}>1 hour</option>
                <option value={120}>2 hours</option>
                <option value={240}>4 hours</option>
                <option value={480}>8 hours (Full day)</option>
                <option value={1440}>24 hours</option>
              </select>
            </label>

            {isPlatform && (
              <label className="block text-xs font-bold text-[#526861]">
                Return Station
                <select
                  value={returnStationId}
                  onChange={(e) => setReturnStationId(e.target.value)}
                  required
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#dce5e0] bg-white px-3 text-xs text-[#173341]"
                >
                  {stations.filter((s) => s.is_active).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.assigned_count}/{s.capacity} docks)
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {!isPlatform && (
            <label className="block text-xs font-bold text-[#526861]">
              Note to Owner (optional)
              <input
                value={pickupNotes}
                onChange={(e) => setPickupNotes(e.target.value)}
                placeholder="Preferred pickup time or message for owner"
                maxLength={500}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#dce5e0] bg-white px-3 text-xs text-[#173341]"
              />
            </label>
          )}

          {error && <div className="rounded-lg bg-[#fff0ed] p-2.5 text-xs text-[#a34231]">{error}</div>}
          {quoteError && <div className="rounded-lg bg-[#fff0ed] p-2.5 text-xs text-[#a34231]">Could not calculate the booking estimate: {quoteError}</div>}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2 text-xs text-[#526861]">
              <Clock size={14} className="text-[#26784f]" />
              <span>
                Estimated fare:{' '}
                <strong className="text-sm text-[#122b3a]">
                  {quoteLoading ? 'Calculating...' : quote ? `${quote.currency} ${Number(quote.estimatedFare).toFixed(2)}` : 'Unavailable'}
                </strong>
                <span className="mt-0.5 block text-[10px] text-[#73838a]">
                  {quote?.estimatedDistanceKm
                    ? `Estimate uses ${quote.estimatedDistanceKm} km; final fare uses recorded ride distance.`
                    : 'Final fare is based on actual ride time.'}
                </span>
              </span>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="secondary-button !h-10 !text-xs">
                Cancel
              </button>
              <button type="submit" disabled={busy || quoteLoading || !quote} className="primary-button !h-10 !text-xs">
                {busy ? 'Booking...' : isPlatform ? 'Confirm Reservation' : 'Send Rental Request'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
