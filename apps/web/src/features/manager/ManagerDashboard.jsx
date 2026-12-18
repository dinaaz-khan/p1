import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Activity from 'lucide-react/dist/esm/icons/activity.js';
import AlertCircle from 'lucide-react/dist/esm/icons/circle-alert.js';
import ArrowRightLeft from 'lucide-react/dist/esm/icons/arrow-right-left.js';
import BarChart3 from 'lucide-react/dist/esm/icons/bar-chart-3.js';
import Bell from 'lucide-react/dist/esm/icons/bell.js';
import Bike from 'lucide-react/dist/esm/icons/bike.js';
import CalendarCheck from 'lucide-react/dist/esm/icons/calendar-check.js';
import FileText from 'lucide-react/dist/esm/icons/file-text.js';
import LayoutDashboard from 'lucide-react/dist/esm/icons/layout-dashboard.js';
import Leaf from 'lucide-react/dist/esm/icons/leaf.js';
import LogOut from 'lucide-react/dist/esm/icons/log-out.js';
import MapPin from 'lucide-react/dist/esm/icons/map-pin.js';
import RefreshCw from 'lucide-react/dist/esm/icons/refresh-cw.js';
import Settings from 'lucide-react/dist/esm/icons/settings.js';
import ShieldAlert from 'lucide-react/dist/esm/icons/shield-alert.js';
import Users from 'lucide-react/dist/esm/icons/users.js';
import Wrench from 'lucide-react/dist/esm/icons/wrench.js';
import { api, setAccessToken } from '../../lib/api.js';
import { NotificationBell } from '../../components/NotificationBell.jsx';
import { ManagerBicyclesPage, ManagerStationsPage } from '../stations/StationsPages.jsx';
import { ManagerListingsPage } from '../listings/ManagerListingsPage.jsx';
import {
  ManagerBookingsPanel,
  ManagerDemandPanel,
  ManagerMaintenancePanel,
  ManagerNotificationsAuditPanel,
  ManagerRedistributionPanel,
  ManagerReportsPanel,
  ManagerSettingsPanel,
  ManagerSustainabilityPanel,
  ManagerUsageTrackingPanel,
  ManagerUsersPanel
} from './ManagerOperationsPanels.jsx';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'bicycles', label: 'Bicycle Management', icon: Bike },
  { id: 'stations', label: 'Station Management', icon: MapPin },
  { id: 'bookings', label: 'Booking Management', icon: CalendarCheck },
  { id: 'users', label: 'User Management', icon: Users },
  { id: 'listings', label: 'User Bicycle Listings', icon: FileText },
  { id: 'reports', label: 'Reports', icon: ShieldAlert },
  { id: 'maintenance', label: 'Maintenance', icon: Wrench },
  { id: 'usage', label: 'Bicycle Usage Tracking', icon: Activity },
  { id: 'demand', label: 'Demand Analytics', icon: BarChart3 },
  { id: 'redistribution', label: 'Redistribution Analyzer', icon: ArrowRightLeft },
  { id: 'sustainability', label: 'Sustainability Analytics', icon: Leaf },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings }
];

export function ManagerDashboard({ user, onUserUpdate, initialSection = 'overview' }) {
  const navigate = useNavigate();
  const [section, setSection] = useState(initialSection);
  const [overview, setOverview] = useState(null);
  const [stations, setStations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ovRes, stRes] = await Promise.all([api('/manager/overview'), api('/manager/stations')]);
      setOverview(ovRes.overview);
      setStations(stRes.stations || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (section === 'overview') loadOverview();
  }, [section, loadOverview]);

  async function signOut() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      setAccessToken(null);
      onUserUpdate?.(null);
      navigate('/manager/login', { replace: true });
    }
  }

  return (
    <div className="min-h-screen bg-[#f4f6f4] text-[#122b3a] lg:flex">
      {/* Sidebar */}
      <aside className="w-full shrink-0 border-b border-[#e1e8e4] bg-[#123446] text-white lg:w-64 lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <Link to="/" className="brand text-white">
            <span className="brand-icon"><Bike size={20} /></span> VeloCity
          </Link>
          <span className="rounded-full bg-[#2c8b61] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider">Manager</span>
        </div>

        <nav className="flex gap-1 overflow-x-auto p-3 lg:flex-col lg:overflow-visible">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${
                  active ? 'bg-[#2c8b61] text-white' : 'text-[#c2d0d4] hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon size={15} />
                <span className="whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[#e1e8e4] bg-white/95 px-6 py-3 backdrop-blur-xs">
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#739684]">OPERATIONS CENTER</span>
            <h1 className="text-lg font-bold text-[#122b3a]">
              {NAV_ITEMS.find((i) => i.id === section)?.label || 'Manager Dashboard'}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <NotificationBell />
            <span className="hidden text-xs font-semibold text-[#526861] sm:inline">{user?.email}</span>
            <button type="button" onClick={signOut} className="secondary-button !h-9 !px-3 !text-xs">
              <LogOut size={14} /> Sign out
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-6xl p-5 sm:p-6 space-y-6">
          {section === 'overview' && (
            <>
              {error && <div className="station-alert"><AlertCircle size={16} />{error}</div>}
              {loading ? (
                <div className="station-empty">Loading live operations metrics...</div>
              ) : overview && (
                <>
                  <div className="flex justify-end">
                    <button type="button" onClick={loadOverview} className="secondary-button !h-8 !px-3 !text-xs">
                      <RefreshCw size={13} /> Refresh metrics
                    </button>
                  </div>

                  <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    <div className="rounded-xl border border-[#e2e9e5] bg-white p-4"><span className="text-[11px] text-[#73838a]">Total Fleet</span><b className="mt-1 block text-2xl font-bold">{overview.total_bicycles}</b></div>
                    <div className="rounded-xl border border-[#e2e9e5] bg-white p-4"><span className="text-[11px] text-[#73838a]">Available Bicycles</span><b className="mt-1 block text-2xl font-bold text-[#26784f]">{overview.available_bicycles}</b></div>
                    <div className="rounded-xl border border-[#e2e9e5] bg-white p-4"><span className="text-[11px] text-[#73838a]">Reserved</span><b className="mt-1 block text-2xl font-bold">{overview.reserved_bicycles}</b></div>
                    <div className="rounded-xl border border-[#e2e9e5] bg-white p-4"><span className="text-[11px] text-[#73838a]">In Rides</span><b className="mt-1 block text-2xl font-bold text-[#26784f]">{overview.in_ride_bicycles}</b></div>
                    <div className="rounded-xl border border-[#e2e9e5] bg-white p-4"><span className="text-[11px] text-[#73838a]">Maintenance</span><b className="mt-1 block text-2xl font-bold text-[#b85b3c]">{overview.maintenance_bicycles}</b></div>
                    <div className="rounded-xl border border-[#e2e9e5] bg-white p-4"><span className="text-[11px] text-[#73838a]">Active Stations</span><b className="mt-1 block text-2xl font-bold">{overview.total_stations}</b></div>
                    <div className="rounded-xl border border-[#e2e9e5] bg-white p-4"><span className="text-[11px] text-[#73838a]">Active Bookings</span><b className="mt-1 block text-2xl font-bold">{overview.active_bookings}</b></div>
                    <div className="rounded-xl border border-[#e2e9e5] bg-white p-4"><span className="text-[11px] text-[#73838a]">Pending Reports</span><b className="mt-1 block text-2xl font-bold text-[#b85b3c]">{overview.pending_reports}</b></div>
                    <div className="rounded-xl border border-[#e2e9e5] bg-white p-4"><span className="text-[11px] text-[#73838a]">Pending Listings</span><b className="mt-1 block text-2xl font-bold text-[#9a5b13]">{overview.pending_listings}</b></div>
                    <div className="rounded-xl border border-[#e2e9e5] bg-white p-4"><span className="text-[11px] text-[#73838a]">Overdue Rides</span><b className="mt-1 block text-2xl font-bold text-[#a34231]">{overview.overdue_rides}</b></div>
                    <div className="rounded-xl border border-[#e2e9e5] bg-white p-4"><span className="text-[11px] text-[#73838a]">Active Users</span><b className="mt-1 block text-2xl font-bold">{overview.active_users}</b></div>
                    <div className="rounded-xl border border-[#e2e9e5] bg-white p-4"><span className="text-[11px] text-[#73838a]">Redist. Pending</span><b className="mt-1 block text-2xl font-bold">{overview.pending_redistributions}</b></div>
                  </section>

                  <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
                    <h2 className="text-base font-bold text-[#122b3a]">Station-Wise Availability vs Target Inventory</h2>
                    <div className="mt-4 h-64 w-full">
                      {!stations.length ? (
                        <p className="text-xs text-[#73838a]">Add stations under Station Management to monitor live inventory charts.</p>
                      ) : (
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={stations}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#edf1ee" />
                            <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                            <Tooltip />
                            <Bar dataKey="available_count" name="Available" fill="#26784f" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="target_inventory" name="Target" fill="#efc86e" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      )}
                    </div>
                  </section>
                </>
              )}
            </>
          )}

          {section === 'bicycles' && <ManagerBicyclesPage embedded />}
          {section === 'stations' && <ManagerStationsPage embedded />}
          {section === 'bookings' && <ManagerBookingsPanel />}
          {section === 'users' && <ManagerUsersPanel currentUserId={user?.id} />}
          {section === 'listings' && <ManagerListingsPage embedded />}
          {section === 'reports' && <ManagerReportsPanel />}
          {section === 'maintenance' && <ManagerMaintenancePanel />}
          {section === 'usage' && <ManagerUsageTrackingPanel />}
          {section === 'demand' && <ManagerDemandPanel />}
          {section === 'redistribution' && <ManagerRedistributionPanel />}
          {section === 'sustainability' && <ManagerSustainabilityPanel />}
          {section === 'notifications' && <ManagerNotificationsAuditPanel />}
          {section === 'settings' && <ManagerSettingsPanel user={user} onUserUpdate={onUserUpdate} />}
        </main>
      </div>
    </div>
  );
}
