import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Activity from 'lucide-react/dist/esm/icons/activity.js';
import AlertCircle from 'lucide-react/dist/esm/icons/circle-alert.js';
import ArrowRightLeft from 'lucide-react/dist/esm/icons/arrow-right-left.js';
import BarChart3 from 'lucide-react/dist/esm/icons/bar-chart-3.js';
import Bike from 'lucide-react/dist/esm/icons/bike.js';
import Bell from 'lucide-react/dist/esm/icons/bell.js';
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
import { Brand } from '../../components/Brand.jsx';
import { NotificationBell } from '../../components/NotificationBell.jsx';
import { DashboardShell } from '../../components/DashboardShell.jsx';
import { DashboardPageHeading } from '../../components/DashboardPageHeading.jsx';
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
  { id: 'listings', label: 'Listing Approvals', icon: FileText },
  { id: 'reports', label: 'Reports', icon: ShieldAlert },
  { id: 'maintenance', label: 'Maintenance', icon: Wrench },
  { id: 'usage', label: 'Bicycle Usage Tracking', icon: Activity },
  { id: 'demand', label: 'Demand Analytics', icon: BarChart3 },
  { id: 'demand-prediction', label: 'Demand Prediction', icon: BarChart3 },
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

  const managerNavGroups = [
    { label: 'Overview', items: [NAV_ITEMS[0]] },
    { label: 'Operations', items: NAV_ITEMS.filter((item) => ['bicycles','stations','bookings','users'].includes(item.id)).map((item) => ({ ...item })) },
    { label: 'Peer-to-peer', items: [
      { ...NAV_ITEMS.find((item) => item.id === 'listings'), badge: overview?.pending_listings },
      { id: 'rental-monitoring', label: 'Rental Monitoring', icon: NAV_ITEMS.find((item) => item.id === 'bookings').icon }
    ] },
    { label: 'Maintenance & support', items: NAV_ITEMS.filter((item) => ['reports','maintenance'].includes(item.id)) },
    { label: 'Analytics & intelligence', items: NAV_ITEMS.filter((item) => ['demand','demand-prediction','redistribution','usage','sustainability'].includes(item.id)) },
    { label: 'Account', items: [
      NAV_ITEMS.find((item) => item.id === 'settings'),
      { id: '__logout__', label: 'Logout', icon: LogOut }
    ].filter(Boolean) }
  ].map((group) => ({ ...group, items: group.items.map((item) => item.id === 'reports' ? { ...item, badge: overview?.pending_reports } : item) }));
  const activeSection = managerNavGroups.flatMap((group) => group.items).find((item) => item.id === section);
  const managerSectionDescriptions = {
    bicycles: 'Manage the platform fleet, station assignments, availability, and recorded usage.',
    stations: 'Review station capacity and inventory using the existing station map and controls.',
    bookings: 'Review platform and peer-to-peer reservations, ride status, and payment records.',
    'rental-monitoring': 'Monitor current and historical platform and peer-to-peer rental activity.',
    users: 'Search member accounts and manage account access.',
    listings: 'Review pending peer-to-peer bicycle submissions and their approval status.',
    reports: 'Triage member-submitted station and bicycle reports.',
    maintenance: 'Track scheduled repairs and bicycle restoration.',
    usage: 'Review overdue rides and historical last-user records; no live GPS is implied.',
    demand: 'Explore observed booking volume by hour and day.',
    'demand-prediction': 'Review transparent rule-based station estimates from recorded bookings.',
    redistribution: 'Review and approve proposed transfers between stations.',
    sustainability: 'Review recorded ride distance and documented emissions estimates.',
    notifications: 'Review operational notifications and audit events.',
    settings: 'Configure platform rates, commission, and manager account security.'
  };

  function navigateSection(id) {
    setSection(id);
    navigate(`/manager/dashboard/${id === 'overview' ? '' : id}`.replace(/\/$/, ''));
  }

  return (
    <DashboardShell
      role="manager"
      groups={managerNavGroups}
      activeId={section}
      onNavigate={navigateSection}
      onSignOut={signOut}
      user={{ display_name: user?.email?.split('@')[0] || 'Manager', email: user?.email }}
      breadcrumbs={['VeloCity', 'Manager', activeSection?.label || 'Dashboard']}
    >
      <div className="space-y-6">
          {section !== 'overview' && (
            <DashboardPageHeading
              eyebrow={activeSection?.label || 'OPERATIONS'}
              title={activeSection?.label || 'Manager dashboard'}
              description={managerSectionDescriptions[section] || 'Use live platform data to review current operations.'}
            />
          )}
          {section === 'overview' && (
            <>
              {error && <div className="station-alert"><AlertCircle size={16} />{error}</div>}
              {loading ? (
                <div className="station-empty">Loading live operations metrics...</div>
              ) : overview && (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-[#dde7e1] bg-white p-5">
                    <div>
                      <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#739684]">Operations overview</span>
                      <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#122b3a]">Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}, Manager</h1>
                      <p className="mt-1 text-xs text-[#617775]">
                        {new Date().toLocaleString(undefined, { weekday: 'long', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                    <button type="button" onClick={loadOverview} className="secondary-button !h-9 !px-3 !text-xs">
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
          {section === 'rental-monitoring' && <ManagerBookingsPanel />}
          {section === 'reports' && <ManagerReportsPanel />}
          {section === 'maintenance' && <ManagerMaintenancePanel />}
          {section === 'usage' && <ManagerUsageTrackingPanel />}
          {section === 'demand' && <ManagerDemandPanel view="analytics" />}
          {section === 'demand-prediction' && <ManagerDemandPanel view="prediction" />}
          {section === 'redistribution' && <ManagerRedistributionPanel />}
          {section === 'sustainability' && <ManagerSustainabilityPanel />}
          {section === 'notifications' && <ManagerNotificationsAuditPanel />}
          {section === 'settings' && <ManagerSettingsPanel user={user} onUserUpdate={onUserUpdate} />}
      </div>
    </DashboardShell>
  );
}

export function JudgeManagerDashboard({ user, onUserUpdate }) {
  const navigate = useNavigate();
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api('/manager/demo-overview')
      .then((result) => setOverview(result.overview))
      .catch((cause) => setError(cause.message))
      .finally(() => setLoading(false));
  }, []);

  async function signOut() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      setAccessToken(null);
      onUserUpdate?.(null);
      navigate('/manager/login', { replace: true });
    }
  }

  const metrics = [
    ['Platform bicycles', 'total_bicycles'],
    ['Available bicycles', 'available_bicycles'],
    ['Active stations', 'total_stations'],
    ['Active bookings', 'active_bookings'],
    ['Pending reports', 'pending_reports'],
    ['Pending listings', 'pending_listings']
  ];

  return (
    <DashboardShell
      role="manager"
      groups={[{ label: 'Judge preview', items: [{ id: 'overview', label: 'Read-only overview', icon: LayoutDashboard }] }]}
      activeId="overview"
      onNavigate={() => {}}
      onSignOut={signOut}
      user={{ display_name: user?.display_name || 'Judge manager', email: user?.email }}
      breadcrumbs={['VeloCity', 'Judge preview', 'Read-only overview']}
      topbarActions={<span className="rounded-full bg-[#e7f3eb] px-3 py-1 text-xs font-semibold text-[#26784f]">Read-only judge access</span>}
      showNotifications={false}
    >
      <div className="space-y-6">
        <section className="rounded-xl border border-[#dde7e1] bg-white p-5">
          <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#739684]">Operations preview</span>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#122b3a]">Manager dashboard</h1>
          <p className="mt-2 text-sm text-[#617775]">This judge account can view aggregate metrics only. Personal account details and management actions are unavailable.</p>
        </section>
        {error && <div className="station-alert" role="alert">{error}</div>}
        {loading ? (
          <div className="station-empty" role="status">Loading demo metrics…</div>
        ) : overview && (
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Aggregate platform metrics">
            {metrics.map(([label, key]) => (
              <div className="rounded-xl border border-[#e2e9e5] bg-white p-4" key={key}>
                <span className="text-[11px] text-[#73838a]">{label}</span>
                <b className="mt-1 block text-2xl font-bold text-[#122b3a]">{overview[key]}</b>
              </div>
            ))}
          </section>
        )}
      </div>
    </DashboardShell>
  );
}
