import { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import AlertTriangle from 'lucide-react/dist/esm/icons/triangle-alert.js';
import ArrowRightLeft from 'lucide-react/dist/esm/icons/arrow-right-left.js';
import Check from 'lucide-react/dist/esm/icons/check.js';
import Leaf from 'lucide-react/dist/esm/icons/leaf.js';
import Play from 'lucide-react/dist/esm/icons/play.js';
import Plus from 'lucide-react/dist/esm/icons/plus.js';
import RefreshCw from 'lucide-react/dist/esm/icons/refresh-cw.js';
import Search from 'lucide-react/dist/esm/icons/search.js';
import Wrench from 'lucide-react/dist/esm/icons/wrench.js';
import X from 'lucide-react/dist/esm/icons/x.js';
import { api } from '../../lib/api.js';
import { ConfirmDialog } from '../../components/FeedbackComponents.jsx';

export function ManagerBookingsPanel() {
  const [bookings, setBookings] = useState([]);
  const [status, setStatus] = useState('');
  const [bookingType, setBookingType] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      if (bookingType) params.set('bookingType', bookingType);
      const data = await api(`/manager/bookings?${params}`);
      setBookings(data.bookings || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [status, bookingType]);

  useEffect(() => { load(); }, [load]);

  return (
    <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="eyebrow">BOOKING OPERATIONS</span>
          <h2 className="text-xl font-bold text-[#122b3a]">All Bookings ({bookings.length})</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <select value={bookingType} onChange={(e) => setBookingType(e.target.value)} className="h-9 rounded-lg border border-[#dce5e0] bg-white px-3 text-xs">
            <option value="">All types</option>
            <option value="platform">Platform</option>
            <option value="p2p">Peer-to-peer</option>
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 rounded-lg border border-[#dce5e0] bg-white px-3 text-xs">
            <option value="">All statuses</option>
            <option value="pending_approval">Pending approval</option>
            <option value="reserved">Reserved</option>
            <option value="in_ride">In ride</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
            <option value="rejected">Rejected</option>
          </select>
          <button type="button" className="icon-button" onClick={load} disabled={loading} aria-label="Refresh bookings"><RefreshCw size={15} /></button>
        </div>
      </div>
      {error && (
        <div className="station-alert" role="alert">
          <span>{error}</span>
          <button type="button" onClick={load} disabled={loading} className="ml-3 font-bold underline">Retry</button>
        </div>
      )}
      {loading ? (
        <div className="station-empty" role="status">Loading bookings…</div>
      ) : error ? null : !bookings.length ? (
        <div className="station-empty">No bookings match the selected filters.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#e7ece9] text-[10px] uppercase tracking-wider text-[#73838a]">
              <tr>
                <th className="py-2 pr-3">Rider</th>
                <th className="py-2 pr-3">Bicycle</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Route</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Fare / Payment</th>
                <th className="py-2">Reserved</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f4f2]">
              {bookings.map((b) => (
                <tr key={b.id}>
                  <td className="py-2.5 pr-3"><strong>{b.user_name}</strong><div className="text-[10px] text-[#73838a]">{b.user_phone}</div></td>
                  <td className="py-2.5 pr-3 font-semibold">{b.bicycle_name}</td>
                  <td className="py-2.5 pr-3 uppercase text-[10px] font-bold">{b.booking_type}</td>
                  <td className="py-2.5 pr-3 text-[#526861]">{b.pickup_station || '—'} → {b.return_station || '—'}</td>
                  <td className="py-2.5 pr-3"><span className="rounded-full bg-[#f3f6f4] px-2 py-0.5 text-[10px] font-bold uppercase">{b.status.replace('_', ' ')}</span></td>
                  <td className="py-2.5 pr-3">${Number(b.fare_amount ?? b.estimated_fare ?? 0).toFixed(2)} · {b.payment_status || 'pending'}</td>
                  <td className="py-2.5 text-[#73838a]">{new Date(b.reserved_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function ManagerUsersPanel({ currentUserId }) {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [targetUser, setTargetUser] = useState(null);

  const load = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (roleFilter) params.set('role', roleFilter);
      const data = await api(`/manager/users?${params}`);
      setUsers(data.users || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter]);

  useEffect(() => { load(); }, [load]);

  async function toggleActive() {
    if (!targetUser) return;
    setBusy(true);
    setError('');
    try {
      await api(`/manager/users/${targetUser.id}/status`, { method: 'PATCH', body: JSON.stringify({ isActive: !targetUser.is_active }) });
      setTargetUser(null);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="eyebrow">USER ACCOUNTS</span>
          <h2 className="text-xl font-bold text-[#122b3a]">Platform Users ({users.length})</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="flex h-9 items-center gap-2 rounded-lg border border-[#dce5e0] px-3 text-xs">
            <Search size={14} className="text-[#84928f]" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone, email" className="outline-none" />
          </div>
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="h-9 rounded-lg border border-[#dce5e0] bg-white px-3 text-xs">
            <option value="">All roles</option>
            <option value="user">Users</option>
            <option value="manager">Managers</option>
          </select>
        </div>
      </div>
      {error && (
        <div className="station-alert" role="alert">
          <span>{error}</span>
          <button type="button" onClick={load} disabled={loading} className="ml-3 font-bold underline">Retry</button>
        </div>
      )}
      {loading ? (
        <div className="station-empty" role="status">Loading platform users…</div>
      ) : error ? null : !users.length ? (
        <div className="station-empty">No users match the selected search and role.</div>
      ) : <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#e7ece9] text-[10px] uppercase tracking-wider text-[#73838a]">
            <tr>
              <th className="py-2 pr-3">Name</th>
              <th className="py-2 pr-3">Contact</th>
              <th className="py-2 pr-3">Role</th>
              <th className="py-2 pr-3">Activity</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f1f4f2]">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="py-2.5 pr-3 font-bold text-[#122b3a]">{u.display_name}</td>
                <td className="py-2.5 pr-3"><div>{u.phone_e164}</div><div className="text-[10px] text-[#73838a]">{u.email || '—'}</div></td>
                <td className="py-2.5 pr-3 uppercase text-[10px] font-bold">{u.role}</td>
                <td className="py-2.5 pr-3">{u.total_bookings} bookings · {u.total_listings} listings</td>
                <td className="py-2.5 pr-3">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${u.is_active ? 'bg-[#e8f4ec] text-[#26784f]' : 'bg-[#fff0ed] text-[#a34231]'}`}>
                    {u.is_active ? 'Active' : 'Suspended'}
                  </span>
                </td>
                <td className="py-2.5">
                  {u.id !== currentUserId && (
                    <button type="button" onClick={() => setTargetUser(u)} disabled={busy} className="secondary-button !h-7 !px-2.5 !text-[11px]">
                      {u.is_active ? 'Suspend' : 'Activate'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
      <ConfirmDialog
        open={Boolean(targetUser)}
        title={targetUser?.is_active ? 'Suspend this account?' : 'Reactivate this account?'}
        description={targetUser?.is_active
          ? `Suspending ${targetUser.display_name} disables their account access.`
          : `Reactivating ${targetUser?.display_name} restores their account access.`}
        confirmLabel={targetUser?.is_active ? 'Suspend account' : 'Reactivate account'}
        destructive={Boolean(targetUser?.is_active)}
        busy={busy}
        onCancel={() => setTargetUser(null)}
        onConfirm={toggleActive}
      />
    </section>
  );
}

export function ManagerReportsPanel() {
  const [reports, setReports] = useState([]);
  const [edits, setEdits] = useState({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await api('/manager/reports');
      setReports(data.reports || []);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function saveReport(r, createMaintenance = false) {
    setError('');
    setNotice('');
    const e = edits[r.id] || {};
    try {
      await api(`/manager/reports/${r.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: e.status ?? r.status,
          priority: e.priority ?? r.priority,
          assignedToName: e.assignedToName ?? r.assigned_to_name,
          resolutionNotes: e.resolutionNotes ?? r.resolution_notes,
          createMaintenance
        })
      });
      setNotice(createMaintenance ? 'Report updated & maintenance ticket scheduled.' : 'Report updated.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <span className="eyebrow">ISSUE TRIAGE</span>
          <h2 className="text-xl font-bold text-[#122b3a]">Reports ({reports.length})</h2>
        </div>
        <button type="button" className="icon-button" onClick={load}><RefreshCw size={15} /></button>
      </div>
      {error && <div className="station-alert">{error}</div>}
      {notice && <div className="station-success">{notice}</div>}
      {!reports.length ? (
        <div className="station-empty">No reports submitted yet.</div>
      ) : (
        <div className="space-y-3">
          {reports.map((r) => {
            const ed = edits[r.id] || {};
            return (
              <article key={r.id} className="rounded-xl border border-[#e2e9e5] p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <strong className="uppercase text-[#122b3a]">{r.category.replace('_', ' ')}</strong>
                    <span className="ml-2 text-[#617775]">by {r.reporter_name} ({r.reporter_phone})</span>
                    <p className="mt-1 text-[#243c47]">{r.description}</p>
                    <small className="text-[#73838a]">
                      {r.station_name ? `Station: ${r.station_name} · ` : ''}{r.bicycle_name ? `Bicycle: ${r.bicycle_name} · ` : ''}{new Date(r.created_at).toLocaleString()}
                    </small>
                  </div>
                  {r.photo_url && (
                    <a href={r.photo_url} target="_blank" rel="noreferrer" className="text-[#26784f] font-bold underline">View Photo</a>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                  <select
                    value={ed.status ?? r.status}
                    onChange={(e) => setEdits((p) => ({ ...p, [r.id]: { ...p[r.id], status: e.target.value } }))}
                    className="h-9 rounded-lg border border-[#dce5e0] bg-white px-2.5"
                  >
                    <option value="pending">Pending</option>
                    <option value="under_review">Under review</option>
                    <option value="in_progress">In progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="rejected">Rejected</option>
                  </select>
                  <select
                    value={ed.priority ?? r.priority}
                    onChange={(e) => setEdits((p) => ({ ...p, [r.id]: { ...p[r.id], priority: e.target.value } }))}
                    className="h-9 rounded-lg border border-[#dce5e0] bg-white px-2.5"
                  >
                    <option value="low">Low priority</option>
                    <option value="medium">Medium priority</option>
                    <option value="high">High priority</option>
                    <option value="critical">Critical</option>
                  </select>
                  <input
                    placeholder="Assign technician"
                    value={ed.assignedToName ?? r.assigned_to_name ?? ''}
                    onChange={(e) => setEdits((p) => ({ ...p, [r.id]: { ...p[r.id], assignedToName: e.target.value } }))}
                    className="h-9 rounded-lg border border-[#dce5e0] px-2.5"
                  />
                  <input
                    placeholder="Resolution notes"
                    value={ed.resolutionNotes ?? r.resolution_notes ?? ''}
                    onChange={(e) => setEdits((p) => ({ ...p, [r.id]: { ...p[r.id], resolutionNotes: e.target.value } }))}
                    className="h-9 rounded-lg border border-[#dce5e0] px-2.5"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => saveReport(r, false)} className="primary-button !h-8 !px-3 !text-xs">Save update</button>
                  {r.bicycle_id && (
                    <button type="button" onClick={() => saveReport(r, true)} className="secondary-button !h-8 !px-3 !text-xs">
                      <Wrench size={13} /> Schedule Maintenance Ticket
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function ManagerMaintenancePanel() {
  const [records, setRecords] = useState([]);
  const [bicycles, setBicycles] = useState([]);
  const [form, setForm] = useState({ bicycleId: '', assignedToName: '', issueSummary: '', cost: '0' });
  const [showAdd, setShowAdd] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [mRes, bRes] = await Promise.all([api('/maintenance'), api('/manager/bicycles')]);
      setRecords(mRes.records || []);
      setBicycles(bRes.bicycles || []);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function createTicket(e) {
    e.preventDefault();
    setError('');
    try {
      await api('/maintenance', { method: 'POST', body: JSON.stringify({ ...form, cost: Number(form.cost) || 0 }) });
      setShowAdd(false);
      setForm({ bicycleId: '', assignedToName: '', issueSummary: '', cost: '0' });
      setNotice('Maintenance record created.');
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function updateStatus(id, status) {
    setError('');
    try {
      await api(`/maintenance/${id}`, { method: 'PATCH', body: JSON.stringify({ status, restoreBicycleAvailable: true }) });
      setNotice(`Maintenance marked ${status.replace('_', ' ')}.`);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <span className="eyebrow">FLEET SERVICE</span>
          <h2 className="text-xl font-bold text-[#122b3a]">Maintenance Records ({records.length})</h2>
        </div>
        <button type="button" onClick={() => setShowAdd(true)} className="primary-button !h-9 !text-xs"><Plus size={15} /> Log maintenance</button>
      </div>
      {error && <div className="station-alert">{error}</div>}
      {notice && <div className="station-success">{notice}</div>}

      {showAdd && (
        <form onSubmit={createTicket} className="rounded-xl border border-[#dce8e0] bg-[#f7faf8] p-4 space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <select required value={form.bicycleId} onChange={(e) => setForm((p) => ({ ...p, bicycleId: e.target.value }))} className="h-9 rounded-lg border border-[#dce5e0] bg-white px-2.5">
              <option value="">Select platform bicycle</option>
              {bicycles.filter((b) => b.ownership_type === 'platform').map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.status})</option>
              ))}
            </select>
            <input placeholder="Technician name" value={form.assignedToName} onChange={(e) => setForm((p) => ({ ...p, assignedToName: e.target.value }))} className="h-9 rounded-lg border border-[#dce5e0] bg-white px-2.5" />
            <input type="number" min="0" step="0.01" placeholder="Est. cost" value={form.cost} onChange={(e) => setForm((p) => ({ ...p, cost: e.target.value }))} className="h-9 rounded-lg border border-[#dce5e0] bg-white px-2.5" />
          </div>
          <input required minLength={3} placeholder="Issue summary (e.g. Rear brake pad replacement)" value={form.issueSummary} onChange={(e) => setForm((p) => ({ ...p, issueSummary: e.target.value }))} className="h-9 w-full rounded-lg border border-[#dce5e0] bg-white px-2.5" />
          <div className="flex gap-2">
            <button type="submit" className="primary-button !h-8 !px-3 !text-xs">Create ticket</button>
            <button type="button" onClick={() => setShowAdd(false)} className="secondary-button !h-8 !px-3 !text-xs">Cancel</button>
          </div>
        </form>
      )}

      {!records.length ? (
        <div className="station-empty">No maintenance records found.</div>
      ) : (
        <div className="space-y-2.5">
          {records.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e7ece9] p-3.5 text-xs">
              <div>
                <div className="flex items-center gap-2">
                  <strong className="text-[#122b3a]">{m.bicycle_name}</strong>
                  <span className="rounded-full bg-[#fff4e5] px-2 py-0.5 text-[10px] font-bold uppercase text-[#9a5b13]">{m.status.replace('_', ' ')}</span>
                </div>
                <p className="mt-1 text-[#4f6468]">{m.issue_summary}</p>
                <span className="text-[10px] text-[#73838a]">
                  Tech: {m.assigned_to_name || 'Unassigned'} · Cost: ${Number(m.cost || 0).toFixed(2)} · Station: {m.station_name || '—'}
                </span>
              </div>
              <div className="flex gap-2">
                {m.status === 'scheduled' && (
                  <button type="button" onClick={() => updateStatus(m.id, 'in_progress')} className="secondary-button !h-8 !px-3 !text-xs">Start repair</button>
                )}
                {['scheduled', 'in_progress'].includes(m.status) && (
                  <button type="button" onClick={() => updateStatus(m.id, 'completed')} className="primary-button !h-8 !px-3 !text-xs">Complete & Restore</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function ManagerUsageTrackingPanel() {
  const [usage, setUsage] = useState([]);
  const [overdue, setOverdue] = useState([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [uRes, oRes] = await Promise.all([api('/manager/bicycles/usage-summary'), api('/manager/overdue-rides')]);
      setUsage(uRes.usage || []);
      setOverdue(oRes.overdueRides || []);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-5">
      {error && <div className="station-alert">{error}</div>}
      <section className="rounded-2xl border border-[#f5c7be] bg-[#fff8f6] p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#a34231]">
            <AlertTriangle size={18} />
            <h2 className="text-base font-bold">Overdue Rides ({overdue.length})</h2>
          </div>
          <button type="button" className="icon-button" onClick={load}><RefreshCw size={15} /></button>
        </div>
        {!overdue.length ? (
          <p className="mt-2 text-xs text-[#617775]">No overdue rides currently detected.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {overdue.map((o) => (
              <div key={o.id} className="rounded-xl border border-[#f5c7be] bg-white p-3 text-xs">
                <strong>{o.bicycle_name}</strong> · Rider: {o.user_name} ({o.user_phone}) · Overdue by <strong className="text-[#a34231]">{o.overdue_minutes} min</strong>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
        <span className="eyebrow">HISTORICAL AUDIT</span>
        <h2 className="mt-1 text-xl font-bold text-[#122b3a]">Bicycle Usage & Last Recorded User</h2>
        <p className="text-xs text-[#617775]">Shows historical last-user and last confirmed return station records (live GPS is not claimed without active device permission).</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#e7ece9] text-[10px] uppercase tracking-wider text-[#73838a]">
              <tr>
                <th className="py-2 pr-3">Bicycle</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Last User</th>
                <th className="py-2 pr-3">Last Booking / Ride</th>
                <th className="py-2 pr-3">Pickup → Drop-off</th>
                <th className="py-2 pr-3">Duration</th>
                <th className="py-2">Last Confirmed Location</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f4f2]">
              {usage.map((u) => (
                <tr key={u.bicycle_id}>
                  <td className="py-2.5 pr-3"><strong>{u.bicycle_name}</strong><div className="text-[10px] text-[#73838a]">{u.serial_number || u.bicycle_id.slice(0, 8)}</div></td>
                  <td className="py-2.5 pr-3 uppercase text-[10px] font-bold">{u.current_status.replace('_', ' ')}</td>
                  <td className="py-2.5 pr-3">
                    {u.last_user_name ? <><strong>{u.last_user_name}</strong><div className="text-[10px] text-[#73838a]">{u.last_user_id?.slice(0, 8)} · {u.last_user_phone}</div></> : 'No rides yet'}
                  </td>
                  <td className="py-2.5 pr-3 text-[11px]">
                    {u.last_booking_id ? <>B: {u.last_booking_id.slice(0, 8)}{u.last_ride_id ? ` / R: ${u.last_ride_id.slice(0, 8)}` : ''}</> : '—'}
                  </td>
                  <td className="py-2.5 pr-3">{u.pickup_station || '—'} → {u.dropoff_station || '—'}</td>
                  <td className="py-2.5 pr-3">{u.ride_duration_minutes != null ? `${u.ride_duration_minutes} min` : '—'}</td>
                  <td className="py-2.5">{u.last_confirmed_location || u.current_station_name || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export function ManagerDemandPanel({ view = 'analytics' }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await api('/manager/analytics/demand'));
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (error) {
    return (
      <section>
        <div className="station-alert" role="alert">{error}</div>
        <button type="button" className="secondary-button !h-9 !text-xs" onClick={load}><RefreshCw size={14} /> Retry</button>
      </section>
    );
  }

  if (!data) {
    return (
      <section>
        <div className="station-empty" role="status">Loading demand data…</div>
      </section>
    );
  }

  if (view === 'prediction') {
    return (
      <div className="space-y-5">
        <div className="flex justify-end">
          <button type="button" className="icon-button" title="Refresh forecast" onClick={load}><RefreshCw size={15} /></button>
        </div>
        <div className="rounded-xl border border-[#dce8e0] bg-white px-4 py-3 text-xs text-[#526861]">
          <strong className="text-[#173341]">Forecast data:</strong> {data.data_status?.note}
          <span className="ml-1">Observed bookings: {data.data_status?.total_observed_bookings ?? 0}.</span>
        </div>
        <section className="dashboard-page-section">
          <div className="dashboard-section-heading">
            <div>
              <h2>Next-day station estimates</h2>
              <p>Stations without sufficient history are explicitly marked as low-confidence estimates.</p>
            </div>
            <span className="dashboard-data-badge">Deterministic estimate</span>
          </div>
          {!(data.predictions || []).length ? (
            <div className="station-empty">No active station data is available for a forecast.</div>
          ) : (
            <div className="dashboard-table-wrap">
              <table className="dashboard-data-table">
                <thead><tr>
                  <th>Station</th><th>7-day observed pickups</th><th>Estimated next-day demand</th><th>Confidence</th><th>Data source</th>
                </tr></thead>
                <tbody>{data.predictions.map((prediction) => (
                  <tr key={prediction.station_id}>
                    <td><strong>{prediction.station_name}</strong></td>
                    <td>{prediction.observed_7d_pickups}</td>
                    <td><strong>{Number(prediction.predicted_next_day_demand).toFixed(2)}</strong></td>
                    <td><span className={`dashboard-status ${prediction.confidence_level === 'medium' ? 'is-info' : 'is-warning'}`}>{prediction.confidence_level.replaceAll('_', ' ')}</span></td>
                    <td>{prediction.is_sample ? 'Hypothetical sample station' : 'Observed platform activity'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
        <section className="dashboard-methodology">
          <h2>How this estimate is calculated</h2>
          <p>For each active station, the API derives a 7-day daily average from observed pickups. With at least five observed bookings across the network, the estimate is the greater of that average and half the station target inventory. With less history, only the raw average is shown and confidence is marked insufficient.</p>
          <p>Use this as an operational reference, not a guarantee of future demand. Sample stations are labeled and must not be interpreted as live locations.</p>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5">
        <div className="flex justify-end">
          <button type="button" className="icon-button" title="Refresh analytics" onClick={load}><RefreshCw size={15} /></button>
        </div>
        <>
          <div className="rounded-xl border border-[#dce8e0] bg-[#f7faf8] px-4 py-3 text-xs text-[#24563e]">
            <strong>Data Status:</strong> {data.data_status?.note} (Observed bookings: {data.data_status?.total_observed_bookings ?? 0})
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
              <h2 className="text-base font-bold text-[#122b3a]">Peak-Hour Booking Distribution</h2>
              <div className="mt-4 h-60 w-full">
                {!(data.hourly_demand || []).length ? (
                  <p className="text-xs text-[#73838a]">No booking timestamps recorded yet.</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.hourly_demand}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#edf1ee" />
                      <XAxis dataKey="hour" tickFormatter={(h) => `${h}:00`} tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="bookings" fill="#26784f" radius={[5, 5, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </section>

            <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
              <h2 className="text-base font-bold text-[#122b3a]">Daily Booking Trend</h2>
              <div className="mt-4 h-60 w-full">
                {!(data.daily_demand || []).length ? (
                  <p className="text-xs text-[#73838a]">No daily trend data yet.</p>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.daily_demand}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#edf1ee" />
                      <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="bookings" stroke="#26784f" strokeWidth={2.5} />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </section>
          </div>

          <section className="dashboard-page-section">
            <div className="dashboard-section-heading">
              <div><h2>Station demand</h2><p>Observed pickups and current inventory compared with the station target.</p></div>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#e7ece9] text-[10px] uppercase text-[#73838a]">
                  <tr>
                    <th className="py-2 pr-3">Station</th>
                    <th className="py-2 pr-3">Observed Pickups</th>
                    <th className="py-2 pr-3">Est. Next-Day Demand</th>
                    <th className="py-2 pr-3">Confidence</th>
                    <th className="py-2">Data Label</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f4f2]">
                  {(data.predictions || []).map((p) => (
                    <tr key={p.station_id}>
                      <td className="py-2.5 pr-3 font-bold">{p.station_name}</td>
                      <td className="py-2.5 pr-3">{p.observed_7d_pickups}</td>
                      <td className="py-2.5 pr-3">{p.predicted_next_day_demand}</td>
                      <td className="py-2.5 pr-3 uppercase text-[10px] font-bold">{p.confidence_level.replace('_', ' ')}</td>
                      <td className="py-2.5">{p.is_sample ? 'Sample station' : 'Live station'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
    </div>
  );
}

export function ManagerRedistributionPanel() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await api('/redistribution'));
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function generate() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api('/redistribution/generate', { method: 'POST' });
      setNotice(`Generated ${res.createdCount} new redistribution recommendation(s).`);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function review(id, approve) {
    setBusy(true);
    setError('');
    try {
      await api(`/redistribution/${id}/${approve ? 'approve' : 'reject'}`, { method: 'POST', body: JSON.stringify({}) });
      setNotice(approve ? 'Recommendation approved and transfer task assigned.' : 'Recommendation rejected.');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function transferStep(transferId, step) {
    setBusy(true);
    setError('');
    try {
      await api(`/redistribution/transfers/${transferId}/${step}`, { method: 'POST' });
      setNotice(step === 'start' ? 'Transfer marked IN_TRANSIT.' : 'Transfer completed and station inventory updated.');
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="eyebrow">FLEET REBALANCING</span>
          <h2 className="text-xl font-bold text-[#122b3a]">Redistribution Analyzer</h2>
          <p className="text-xs text-[#617775]">Only platform-owned bicycles are transferred. No transfer runs without manager approval.</p>
        </div>
        <button type="button" disabled={busy} onClick={generate} className="primary-button !h-10 !text-xs">
          <ArrowRightLeft size={15} /> Analyze & Generate Recommendations
        </button>
      </div>

      {error && <div className="station-alert">{error}</div>}
      {notice && <div className="station-success">{notice}</div>}

      {data && (
        <>
          <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
            <h3 className="text-base font-bold text-[#122b3a]">Recommendations ({data.persistedRecommendations?.length || 0})</h3>
            {!data.persistedRecommendations?.length ? (
              <p className="mt-2 text-xs text-[#73838a]">No recommendations generated yet. Click Analyze & Generate above when stations have surplus and shortage.</p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {data.persistedRecommendations.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e7ece9] p-3.5 text-xs">
                    <div>
                      <strong>{r.from_station_name} → {r.to_station_name}</strong> ({r.recommended_count} bikes · {(r.distance_m / 1000).toFixed(2)} km)
                      <p className="mt-1 text-[#526861]">{r.rationale}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-[#f3f6f4] px-2.5 py-0.5 text-[10px] font-bold uppercase">{r.status}</span>
                      {r.status === 'pending' && (
                        <>
                          <button type="button" disabled={busy} onClick={() => review(r.id, true)} className="primary-button !h-8 !px-3 !text-xs"><Check size={13} /> Approve</button>
                          <button type="button" disabled={busy} onClick={() => review(r.id, false)} className="secondary-button !h-8 !px-3 !text-xs"><X size={13} /> Reject</button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
            <h3 className="text-base font-bold text-[#122b3a]">Bicycle Transfers ({data.transfers?.length || 0})</h3>
            {!data.transfers?.length ? (
              <p className="mt-2 text-xs text-[#73838a]">No approved transfers yet.</p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {data.transfers.map((t) => (
                  <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e7ece9] p-3.5 text-xs">
                    <div>
                      <strong>{t.from_station_name} → {t.to_station_name}</strong> · {t.bicycle_count} platform bicycle(s)
                      <div className="text-[10px] text-[#73838a]">Status: <strong className="uppercase">{t.status.replace('_', ' ')}</strong></div>
                    </div>
                    <div className="flex gap-2">
                      {t.status === 'assigned' && (
                        <button type="button" disabled={busy} onClick={() => transferStep(t.id, 'start')} className="secondary-button !h-8 !px-3 !text-xs">
                          <Play size={13} /> Start Transit
                        </button>
                      )}
                      {['assigned', 'in_transit'].includes(t.status) && (
                        <button type="button" disabled={busy} onClick={() => transferStep(t.id, 'complete')} className="primary-button !h-8 !px-3 !text-xs">
                          <Check size={13} /> Confirm Completion
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export function ManagerSustainabilityPanel() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/manager/sustainability').then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="station-alert">{error}</div>;
  if (!data) return <div className="station-empty">Loading sustainability analytics...</div>;

  const { stats, stationStats } = data;
  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
          <span className="text-xs font-semibold text-[#73838a]">Community Rides</span>
          <b className="mt-2 block text-3xl font-bold text-[#122b3a]">{stats.total_rides}</b>
        </div>
        <div className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
          <span className="text-xs font-semibold text-[#73838a]">Cycling Distance</span>
          <b className="mt-2 block text-3xl font-bold text-[#122b3a]">{Number(stats.total_distance_km || 0).toFixed(2)} km</b>
        </div>
        <div className="rounded-2xl border border-[#dce8e0] bg-[#e9f5ed] p-5">
          <span className="text-xs font-semibold text-[#21633e]">Est. CO₂ Avoided</span>
          <b className="mt-2 block text-3xl font-bold text-[#26784f]">{Number(stats.total_co2_saved_kg || 0).toFixed(2)} kg</b>
        </div>
        <div className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
          <span className="text-xs font-semibold text-[#73838a]">Active Eco-Riders</span>
          <b className="mt-2 block text-3xl font-bold text-[#122b3a]">{stats.unique_users}</b>
        </div>
      </section>

      <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
        <h2 className="text-base font-bold text-[#122b3a]">Station Sustainability Breakdown</h2>
        <div className="mt-4 h-64 w-full">
          {!stationStats?.length ? (
            <p className="text-xs text-[#73838a]">No station ride data recorded yet.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stationStats}>
                <CartesianGrid strokeDasharray="3 3" stroke="#edf1ee" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="total_co2_saved_kg" name="Est. CO₂ Avoided (kg)" fill="#26784f" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5 text-xs text-[#526861]">
        <div className="flex items-center gap-2 font-bold text-[#122b3a]"><Leaf size={16} className="text-[#26784f]" /> Documented Methodology</div>
        <p className="mt-2">{stats.methodology?.note}</p>
      </section>
    </div>
  );
}

export function ManagerNotificationsAuditPanel() {
  const [notifications, setNotifications] = useState([]);
  const [logs, setLogs] = useState([]);
  useEffect(() => {
    api('/notifications?limit=30').then((r) => setNotifications(r.notifications || [])).catch(() => {});
    api('/manager/audit-logs?limit=40').then((r) => setLogs(r.logs || [])).catch(() => {});
  }, []);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
        <h2 className="text-base font-bold text-[#122b3a]">Operational Notifications</h2>
        <div className="mt-3 max-h-96 space-y-2 overflow-y-auto">
          {!notifications.length ? <p className="text-xs text-[#73838a]">No notifications yet.</p> : notifications.map((n) => (
            <div key={n.id} className="rounded-xl border border-[#edf1ee] p-3 text-xs">
              <strong className="text-[#122b3a]">{n.title}</strong>
              <p className="mt-1 text-[#526861]">{n.message}</p>
              <span className="text-[10px] text-[#8a9995]">{new Date(n.created_at).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
        <h2 className="text-base font-bold text-[#122b3a]">Security & Operations Audit Log</h2>
        <div className="mt-3 max-h-96 space-y-2 overflow-y-auto">
          {!logs.length ? <p className="text-xs text-[#73838a]">No audit events yet.</p> : logs.map((l) => (
            <div key={l.id} className="rounded-xl border border-[#edf1ee] p-2.5 text-xs">
              <div className="flex justify-between font-bold text-[#122b3a]">
                <span>{l.action}</span>
                <span className="text-[10px] text-[#73838a]">{l.actor_name || 'System'}</span>
              </div>
              <span className="text-[10px] text-[#8a9995]">{new Date(l.created_at).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function ManagerSettingsPanel({ user, onUserUpdate }) {
  const [commissionPercent, setCommissionPercent] = useState('15');
  const [platformFee, setPlatformFee] = useState('0');
  const [ratePerKm, setRatePerKm] = useState('3');
  const [hourlyRate, setHourlyRate] = useState('2.50');
  const [dailyRate, setDailyRate] = useState('18');
  const [unlockFee, setUnlockFee] = useState('0.50');
  const [currency, setCurrency] = useState('INR');
  const [overdueMins, setOverdueMins] = useState('15');
  const [twoFa, setTwoFa] = useState(Boolean(user?.two_factor_enabled));
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api('/manager/settings').then((res) => {
      setCommissionPercent(String(res.commission?.commission_percent ?? 15));
      setPlatformFee(String(res.commission?.platform_fee_per_booking ?? 0));
      const p = res.settings?.pricing_defaults || {};
      setRatePerKm(String(p.platformRatePerKm ?? 3));
      setHourlyRate(String(p.platformHourlyRate ?? 2.5));
      setDailyRate(String(p.platformDailyRate ?? 18));
      setUnlockFee(String(p.platformUnlockFee ?? 0.5));
      setCurrency(p.currency || 'INR');
      setOverdueMins(String(p.overdueMinutesThreshold ?? 15));
    }).catch(() => {});
  }, []);

  async function save(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await api('/manager/settings', {
        method: 'PUT',
        body: JSON.stringify({
          commissionPercent: Number(commissionPercent),
          platformFeePerBooking: Number(platformFee),
          pricingDefaults: {
            platformRatePerKm: Number(ratePerKm),
            platformHourlyRate: Number(hourlyRate),
            platformDailyRate: Number(dailyRate),
            platformUnlockFee: Number(unlockFee),
            currency,
            overdueMinutesThreshold: Number(overdueMins)
          }
        })
      });
      setNotice('Platform settings saved.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggle2FA() {
    setError('');
    setNotice('');
    try {
      const next = !twoFa;
      const res = await api('/auth/manager/2fa', { method: 'PATCH', body: JSON.stringify({ enabled: next }) });
      setTwoFa(next);
      onUserUpdate?.(res.user);
      setNotice(next ? 'Manager 2FA enabled.' : 'Manager 2FA disabled.');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
        <span className="eyebrow">PLATFORM CONFIGURATION</span>
        <h2 className="mt-1 text-xl font-bold text-[#122b3a]">Commission & Pricing</h2>
        {error && <div className="station-alert mt-3">{error}</div>}
        {notice && <div className="station-success mt-3">{notice}</div>}
        <form onSubmit={save} className="mt-4 space-y-3 text-xs">
          <label className="block font-bold text-[#526861]">P2P Commission (%)<input type="number" min="0" max="50" step="0.5" value={commissionPercent} onChange={(e) => setCommissionPercent(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#dce5e0] px-3" /></label>
          <label className="block font-bold text-[#526861]">Platform Fee per Booking<input type="number" min="0" step="0.5" value={platformFee} onChange={(e) => setPlatformFee(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#dce5e0] px-3" /></label>
          <label className="block font-bold text-[#526861]">Default Platform Rate (per km)<input type="number" min="0" step="0.25" value={ratePerKm} onChange={(e) => setRatePerKm(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#dce5e0] px-3" /></label>
          <p className="text-[11px] text-[#73838a]">Legacy hourly and daily rates are retained for existing reservations. New platform rides use the per-kilometer rate.</p>
          <label className="block font-bold text-[#526861]">Legacy Platform Hourly Rate<input type="number" min="0" step="0.25" value={hourlyRate} onChange={(e) => setHourlyRate(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#dce5e0] px-3" /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-bold text-[#526861]">Default Platform Daily Rate<input type="number" min="0" step="0.25" value={dailyRate} onChange={(e) => setDailyRate(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#dce5e0] px-3" /></label>
            <label className="block font-bold text-[#526861]">Unlock Fee<input type="number" min="0" step="0.25" value={unlockFee} onChange={(e) => setUnlockFee(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#dce5e0] px-3" /></label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-bold text-[#526861]">Currency<input value={currency} onChange={(e) => setCurrency(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#dce5e0] px-3" /></label>
            <label className="block font-bold text-[#526861]">Overdue Grace (min)<input type="number" min="1" value={overdueMins} onChange={(e) => setOverdueMins(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#dce5e0] px-3" /></label>
          </div>
          <button type="submit" className="primary-button !h-10 !text-xs">Save configuration</button>
        </form>
      </section>

      <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
        <span className="eyebrow">ACCOUNT SECURITY</span>
        <h2 className="mt-1 text-xl font-bold text-[#122b3a]">Manager Two-Factor Authentication</h2>
        <p className="mt-2 text-xs text-[#617775]">
          When enabled, signing into the Manager Console requires both your password and a 6-digit verification challenge.
        </p>
        <div className="mt-4 flex items-center justify-between rounded-xl border border-[#e7ece9] bg-[#f7f8f6] p-4">
          <div className="text-xs">
            <strong className="block text-[#122b3a]">2FA Status: {twoFa ? 'Enabled' : 'Disabled'}</strong>
            <span className="text-[#617775]">Account: {user?.email}</span>
          </div>
          <button type="button" onClick={toggle2FA} className={twoFa ? 'secondary-button !h-9 !text-xs' : 'primary-button !h-9 !text-xs'}>
            {twoFa ? 'Disable 2FA' : 'Enable 2FA'}
          </button>
        </div>
      </section>
    </div>
  );
}
