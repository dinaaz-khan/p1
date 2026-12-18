import { useEffect } from 'react';
import CircleAlert from 'lucide-react/dist/esm/icons/circle-alert.js';
import CircleCheck from 'lucide-react/dist/esm/icons/circle-check.js';
import X from 'lucide-react/dist/esm/icons/x.js';

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
  onCancel,
  busy = false
}) {
  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open, busy, onCancel]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#122b3a]/55 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onCancel(); }}>
      <section className="w-full max-w-md rounded-xl border border-[#dce5e0] bg-white p-5 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="confirm-dialog-title">
        <div className="flex items-start gap-3">
          <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${destructive ? 'bg-[#fff0ed] text-[#a34231]' : 'bg-[#eaf3ed] text-[#26784f]'}`}>
            <CircleAlert size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="confirm-dialog-title" className="text-base font-bold text-[#122b3a]">{title}</h2>
            {description && <p className="mt-1 text-xs leading-relaxed text-[#617775]">{description}</p>}
          </div>
          <button type="button" onClick={onCancel} disabled={busy} className="grid h-8 w-8 place-items-center rounded-lg text-[#73838a] hover:bg-[#f2f5f3]" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onCancel} disabled={busy} className="secondary-button !h-9 !text-xs">Cancel</button>
          <button type="button" onClick={onConfirm} disabled={busy} className={`${destructive ? 'bg-[#a34231] hover:bg-[#883626]' : 'primary-button'} !h-9 !text-xs`}>
            {busy ? 'Please wait...' : confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}

export function Toast({ message, tone = 'success', onClose }) {
  useEffect(() => {
    if (!message) return undefined;
    const timeout = window.setTimeout(onClose, 4500);
    return () => window.clearTimeout(timeout);
  }, [message, onClose]);
  if (!message) return null;
  const success = tone === 'success';
  return (
    <div className={`fixed bottom-5 right-5 z-[90] flex max-w-[calc(100vw-40px)] items-center gap-2 rounded-lg border px-4 py-3 text-xs font-bold shadow-lg ${success ? 'border-[#b9dfc6] bg-[#eff8f2] text-[#21633e]' : 'border-[#f1c8bf] bg-[#fff2ef] text-[#a34231]'}`} role="status">
      {success ? <CircleCheck size={16} /> : <CircleAlert size={16} />}
      <span>{message}</span>
      <button type="button" onClick={onClose} className="ml-2 text-current" aria-label="Dismiss"><X size={14} /></button>
    </div>
  );
}
