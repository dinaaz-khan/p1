import { useCallback, useEffect, useState } from 'react';
import Bell from 'lucide-react/dist/esm/icons/bell.js';
import CheckCheck from 'lucide-react/dist/esm/icons/check-check.js';
import { api } from '../lib/api.js';
import { connectSocket } from '../lib/socket.js';

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const load = useCallback(async () => {
    try {
      const data = await api('/notifications?limit=20');
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // ignore background poll failures
    }
  }, []);

  useEffect(() => {
    load();
    const socket = connectSocket();
    if (socket) {
      socket.on('notification:new', (item) => {
        setNotifications((prev) => [item, ...prev].slice(0, 20));
        setUnreadCount((c) => c + 1);
      });
    }
    return () => {
      if (socket) socket.disconnect();
    };
  }, [load]);

  async function markRead(id) {
    try {
      await api(`/notifications/${id}/read`, { method: 'POST' });
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  }

  async function markAll() {
    try {
      await api('/notifications/read-all', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => { setOpen((v) => !v); if (!open) load(); }}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#dce5e0] bg-white text-[#24563e] hover:bg-[#eef5f0] transition"
        aria-label="Notifications"
      >
        <Bell size={17} />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#26784f] px-1 text-[10px] font-bold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[92vw] rounded-xl border border-[#dce5e0] bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-[#edf1ee] px-4 py-3">
            <span className="text-xs font-bold uppercase tracking-wider text-[#173341]">Notifications</span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAll}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#26784f] hover:underline"
              >
                <CheckCheck size={13} /> Mark all read
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-[#f1f4f2]">
            {!notifications.length ? (
              <div className="p-4 text-center text-xs text-[#73838a]">No notifications yet.</div>
            ) : (
              notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => !n.read_at && markRead(n.id)}
                  className={`block w-full px-4 py-3 text-left transition hover:bg-[#f7faf8] ${!n.read_at ? 'bg-[#f1f8f3]' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#122b3a]">{n.title}</span>
                    {!n.read_at && <span className="h-2 w-2 rounded-full bg-[#26784f]" />}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#5c6d70]">{n.message}</p>
                  <span className="mt-1 block text-[10px] text-[#8a9995]">
                    {new Date(n.created_at).toLocaleString()}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
