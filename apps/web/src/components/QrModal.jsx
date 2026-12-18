import { useEffect, useState } from 'react';
import QrCode from 'lucide-react/dist/esm/icons/qr-code.js';
import X from 'lucide-react/dist/esm/icons/x.js';
import { api } from '../lib/api.js';

export function QrModal({ bookingId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/bookings/${bookingId}/qr`)
      .then(setData)
      .catch((err) => setError(err.message));
  }, [bookingId]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#122b3a]/60 p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="w-full max-w-sm rounded-2xl border border-[#dce5e0] bg-white p-6 text-center shadow-2xl">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#26784f]">
            <QrCode size={15} /> Unlock QR Code
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#e1e8e3] p-1.5 text-[#517064]"
            aria-label="Close"
          >
            <X size={15} />
          </button>
        </div>

        {error ? (
          <p className="mt-4 rounded-lg bg-[#fff0ed] p-3 text-xs text-[#a34231]">{error}</p>
        ) : !data ? (
          <p className="mt-6 text-xs text-[#73838a]">Generating QR code...</p>
        ) : (
          <div className="mt-4 space-y-3">
            <img
              src={data.qrDataUrl}
              alt="Booking unlock QR code"
              className="mx-auto h-48 w-48 rounded-xl border border-[#e7ece9] p-2"
            />
            <div className="rounded-lg bg-[#f3f6f4] px-3 py-2">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-[#73838a]">Unlock Token</span>
              <code className="text-base font-extrabold tracking-widest text-[#122b3a]">{data.qrToken}</code>
            </div>
            <p className="text-[11px] leading-relaxed text-[#617775]">
              {data.note}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
