import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import ArrowRight from 'lucide-react/dist/esm/icons/arrow-right.js';
import Bike from 'lucide-react/dist/esm/icons/bike.js';
import CheckCircle2 from 'lucide-react/dist/esm/icons/circle-check.js';
import Clock from 'lucide-react/dist/esm/icons/clock.js';
import CreditCard from 'lucide-react/dist/esm/icons/credit-card.js';
import Leaf from 'lucide-react/dist/esm/icons/leaf.js';
import LocateFixed from 'lucide-react/dist/esm/icons/locate-fixed.js';
import LogOut from 'lucide-react/dist/esm/icons/log-out.js';
import MapPin from 'lucide-react/dist/esm/icons/map-pin.js';
import QrCode from 'lucide-react/dist/esm/icons/qr-code.js';
import RefreshCw from 'lucide-react/dist/esm/icons/refresh-cw.js';
import Search from 'lucide-react/dist/esm/icons/search.js';
import ShieldCheck from 'lucide-react/dist/esm/icons/shield-check.js';
import Upload from 'lucide-react/dist/esm/icons/upload.js';
import LayoutDashboard from 'lucide-react/dist/esm/icons/layout-dashboard.js';
import CalendarCheck from 'lucide-react/dist/esm/icons/calendar-check.js';
import History from 'lucide-react/dist/esm/icons/history.js';
import FileText from 'lucide-react/dist/esm/icons/file-text.js';
import UserRound from 'lucide-react/dist/esm/icons/user-round.js';
import Settings from 'lucide-react/dist/esm/icons/settings.js';
import { api, setAccessToken, uploadImages } from '../../lib/api.js';
import { DashboardShell } from '../../components/DashboardShell.jsx';
import { ConfirmDialog, Toast } from '../../components/FeedbackComponents.jsx';
import { BikeDetailModal } from '../../components/BikeDetailModal.jsx';
import { QrModal } from '../../components/QrModal.jsx';
import { UserBicyclesPage } from '../bicycles/UserBicyclesPage.jsx';
import { UserListingsPage } from '../listings/ListingsPage.jsx';
import { UserStationsPage } from '../stations/StationsPages.jsx';

const USER_SECTION_SLUGS = {
  'Home': 'overview',
  'Rent a Bicycle': 'find',
  'Give on Rent': 'give',
  'My Bookings': 'bookings',
  'My Listings': 'listings',
  'Ride History': 'rides',
  'Reports': 'reports',
  'Green Mobility': 'mobility',
  'Profile': 'profile',
  'Settings': 'settings'
};

export function UserDashboard({ user, onUserUpdate, initialSection = 'overview' }) {
  const navigate = useNavigate();
  const initialName = Object.entries(USER_SECTION_SLUGS).find(([, slug]) => slug === initialSection)?.[0] || 'Home';
  const [section, setSection] = useState(initialName);
  const [position, setPosition] = useState(null);
  const [geoMessage, setGeoMessage] = useState('');

  // Dashboard home state
  const [dashData, setDashData] = useState(null);

  // Discovery state
  const [discoverMode, setDiscoverMode] = useState('bicycles'); // 'bicycles' | 'stations'
  const [discoveredBikes, setDiscoveredBikes] = useState([]);
  const [discoveryLoading, setDiscoveryLoading] = useState(true);
  const [discoveryError, setDiscoveryError] = useState('');
  const [discoverFilters, setDiscoverFilters] = useState({
    q: '',
    bicycleType: '',
    ownershipType: 'platform',
    maxPrice: ''
  });
  const [selectedBike, setSelectedBike] = useState(null);

  // Bookings & rides
  const [bookings, setBookings] = useState([]);
  const [rides, setRides] = useState([]);
  const [stations, setStations] = useState([]);
  const [qrModalBookingId, setQrModalBookingId] = useState(null);
  const [qrInputs, setQrInputs] = useState({});
  const [returnStationByBooking, setReturnStationByBooking] = useState({});
  const [maintenanceFlagByBooking, setMaintenanceFlagByBooking] = useState({});
  const [paymentConfig, setPaymentConfig] = useState({ configured: false });

  // Reports
  const [reports, setReports] = useState([]);
  const [allBicycles, setAllBicycles] = useState([]);
  const [reportForm, setReportForm] = useState({ stationId: '', bicycleId: '', category: 'other', description: '', photoUrl: '' });
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Sustainability
  const [sustainability, setSustainability] = useState(null);

  // Profile & sessions
  const [profileName, setProfileName] = useState(user.display_name || '');
  const [profileEmail, setProfileEmail] = useState(user.email || '');
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState('');
  const [confirmRevokeSessions, setConfirmRevokeSessions] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadCore = useCallback(async () => {
    try {
      const geoQuery = position ? `?latitude=${position.latitude}&longitude=${position.longitude}` : '';
      const [dash, bks, rds, sts, rpts, sust, payCfg, bikes] = await Promise.all([
        api(`/users/dashboard${geoQuery}`),
        api('/bookings/mine'),
        api('/rides/mine'),
        api('/stations'),
        api('/reports/mine'),
        api('/user/sustainability'),
        api('/payments/config').catch(() => ({ configured: false })),
        api('/bicycles?availability=all')
      ]);
      setDashData(dash);
      setBookings(bks.bookings || []);
      setRides(rds.rides || []);
      setStations(sts.stations || []);
      setReports(rpts.reports || []);
      setSustainability(sust.stats || null);
      setPaymentConfig(payCfg);
      setAllBicycles(bikes.bicycles || []);
    } catch (e) {
      setError(e.message);
    }
  }, [position]);

  const loadDiscovery = useCallback(async () => {
    setDiscoveryLoading(true);
    setDiscoveryError('');
    try {
      const params = new URLSearchParams();
      if (discoverFilters.q.trim()) params.set('q', discoverFilters.q.trim());
      if (discoverFilters.bicycleType) params.set('bicycleType', discoverFilters.bicycleType);
      if (discoverFilters.ownershipType) params.set('ownershipType', discoverFilters.ownershipType);
      if (discoverFilters.maxPrice) params.set('maxPrice', discoverFilters.maxPrice);
      if (position) {
        params.set('latitude', position.latitude);
        params.set('longitude', position.longitude);
      }
      const res = await api(`/bicycles?${params}`);
      setDiscoveredBikes(res.bicycles || []);
    } catch (e) {
      setDiscoveryError(e.message);
    } finally {
      setDiscoveryLoading(false);
    }
  }, [discoverFilters, position]);

  useEffect(() => {
    loadCore();
  }, [loadCore]);

  useEffect(() => {
    loadDiscovery();
  }, [loadDiscovery]);

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    setSessionsError('');
    try {
      const result = await api('/auth/sessions');
      setSessions(result.sessions || []);
    } catch (err) {
      setSessionsError(err.message);
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (section === 'Settings') loadSessions();
  }, [section, loadSessions]);

  function requestLocation() {
    setGeoMessage('');
    if (!navigator.geolocation) {
      setGeoMessage('Geolocation is unavailable in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setPosition({ latitude: coords.latitude, longitude: coords.longitude });
        setGeoMessage(`Location active (${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)})`);
      },
      () => setGeoMessage('Location permission denied. Showing all active stations.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function signOut() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      setAccessToken(null);
      onUserUpdate(null);
      navigate('/', { replace: true });
    }
  }

  async function startRide(bookingId) {
    const qrToken = qrInputs[bookingId]?.trim();
    if (!qrToken) {
      setError('Enter the QR unlock code from “View QR Code” to unlock the bicycle.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api(`/bookings/${bookingId}/start`, { method: 'POST', body: JSON.stringify({ qrToken }) });
      setNotice('QR verified! Bicycle unlocked and ride started.');
      await loadCore();
      await loadDiscovery();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function completeReturn(booking) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = booking.booking_type === 'platform'
        ? {
            stationId: returnStationByBooking[booking.id] || booking.return_station_id,
            needsMaintenance: Boolean(maintenanceFlagByBooking[booking.id])
          }
        : {
            needsMaintenance: Boolean(maintenanceFlagByBooking[booking.id])
          };
      const res = await api(`/bookings/${booking.id}/return`, { method: 'POST', body: JSON.stringify(payload) });
      setNotice(`Ride completed! ${res.distanceKm} km · ${res.durationMinutes} min · ${res.fareCurrency} ${Number(res.fareAmount).toFixed(2)} · ${res.co2SavedKg} kg CO₂ avoided.`);
      await loadCore();
      await loadDiscovery();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelBooking(bookingId) {
    setBusy(true);
    setError('');
    try {
      await api(`/bookings/${bookingId}/cancel`, { method: 'POST' });
      setNotice('Reservation cancelled.');
      await loadCore();
      await loadDiscovery();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function initiatePayment(booking) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const orderData = await api('/payments/orders', { method: 'POST', body: JSON.stringify({ bookingId: booking.id }) });
      if (!window.Razorpay) {
        setNotice(`Razorpay order ${orderData.order.id} created (amount: ${orderData.order.currency} ${(orderData.order.amount / 100).toFixed(2)}). Load Razorpay Checkout script to complete payment.`);
        return;
      }
      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.order.amount,
        currency: orderData.order.currency,
        name: 'VeloCity Mobility',
        description: `Rental: ${orderData.bicycleName}`,
        order_id: orderData.order.id,
        handler: async (response) => {
          try {
            await api('/payments/verify', {
              method: 'POST',
              body: JSON.stringify({
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature
              })
            });
            setNotice('Payment verified and confirmed!');
            await loadCore();
          } catch (err) {
            setError(err.message);
          }
        }
      });
      rzp.open();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitReport(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('/reports', {
        method: 'POST',
        body: JSON.stringify({
          stationId: reportForm.stationId || null,
          bicycleId: reportForm.bicycleId || null,
          category: reportForm.category,
          description: reportForm.description,
          photoUrl: reportForm.photoUrl || null
        })
      });
      setReportForm({ stationId: '', bicycleId: '', category: 'other', description: '', photoUrl: '' });
      setNotice('Report submitted! Managers have been notified.');
      await loadCore();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadReportPhoto(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadImages(files.slice(0, 1));
      if (uploaded[0]) setReportForm((p) => ({ ...p, photoUrl: uploaded[0].url }));
    } catch (err) {
      setError(err.message);
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function saveProfile(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api('/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ displayName: profileName, email: profileEmail })
      });
      onUserUpdate(result.user);
      setNotice('Profile updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function revokeAllSessions() {
    setError('');
    setBusy(true);
    try {
      await api('/auth/sessions/revoke-all', { method: 'POST' });
      setAccessToken(null);
      onUserUpdate(null);
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const sustainabilityChartData = useMemo(() => {
    return rides.slice(0, 10).reverse().map((r, i) => ({
      name: `#${i + 1}`,
      distanceKm: Number(r.distance_km || 0),
      co2Kg: Number(r.co2_saved_kg || 0)
    }));
  }, [rides]);

  const summary = dashData?.summary || {};
  const nearbyStations = dashData?.nearbyStations || [];
  const recentActivity = dashData?.recentActivity || [];

  useEffect(() => {
    const name = Object.entries(USER_SECTION_SLUGS).find(([, slug]) => slug === initialSection)?.[0];
    if (name) setSection(name);
  }, [initialSection]);

  function navigateSection(name) {
    setSection(name);
    setError('');
    setNotice('');
    navigate(`/dashboard/${USER_SECTION_SLUGS[name] || 'overview'}`);
  }

  const userNavGroups = [
    { label: 'Overview', items: [{ id: 'Home', label: 'Dashboard', icon: LayoutDashboard }] },
    { label: 'Bicycle services', items: [
      { id: 'Rent a Bicycle', label: 'Find a Bicycle', icon: MapPin },
      { id: 'Give on Rent', label: 'Give My Bicycle on Rent', icon: Bike },
      { id: 'My Bookings', label: 'My Bookings', icon: CalendarCheck },
      { id: 'My Listings', label: 'My Listings', icon: FileText }
    ] },
    { label: 'My activity', items: [
      { id: 'Ride History', label: 'Ride History', icon: History },
      { id: 'Reports', label: 'Reports', icon: ShieldCheck },
      { id: 'Green Mobility', label: 'Green Mobility', icon: Leaf }
    ] },
    { label: 'Account', items: [
      { id: 'Profile', label: 'Profile', icon: UserRound },
      { id: 'Settings', label: 'Settings', icon: Settings },
      { id: '__logout__', label: 'Logout', icon: LogOut }
    ] }
  ];

  return (
    <DashboardShell
      role="user"
      groups={userNavGroups}
      activeId={section}
      onNavigate={(id) => navigateSection(id)}
      onSignOut={signOut}
      user={user}
      breadcrumbs={['VeloCity', section]}
    >
      <div className="space-y-6">
        {error && <div className="rounded-xl border border-[#f5c7be] bg-[#fff0ed] px-4 py-3 text-xs font-semibold text-[#a34231]">{error}</div>}
        <Toast message={notice} tone="success" onClose={() => setNotice('')} />

        {/* 1. HOME */}
        {section === 'Home' && (
          <div className="space-y-6">
            <section className="rounded-xl border border-[#dde7e1] bg-white p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-5">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#739684]">Overview</span>
                  <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#122b3a] sm:text-3xl">
                    Welcome back, {user.display_name?.split(' ')[0] || 'Member'}
                  </h1>
                  <p className="mt-1 text-xs text-[#617775]">
                    {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
                  </p>
                  {geoMessage && <p className="mt-2 text-xs font-semibold text-[#26784f]">{geoMessage}</p>}
                </div>
                <button type="button" onClick={requestLocation} className="secondary-button !h-10 !text-xs">
                  <LocateFixed size={15} /> {position ? 'Refresh location' : 'Enable location'}
                </button>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <button type="button" onClick={() => navigateSection('Rent a Bicycle')} className="primary-button !h-11 !text-xs">
                  <MapPin size={16} /> Find a bicycle <ArrowRight size={15} />
                </button>
                <button type="button" onClick={() => navigateSection('Give on Rent')} className="secondary-button !h-11 !text-xs">
                  <Bike size={16} /> Give my bicycle on rent
                </button>
                <button type="button" onClick={() => navigateSection('My Bookings')} className="secondary-button !h-11 !text-xs">
                  My Bookings
                </button>
                <button type="button" onClick={() => navigateSection('Reports')} className="secondary-button !h-11 !text-xs">
                  Report an issue
                </button>
              </div>
            </section>

            {/* Live Summary Cards */}
            <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
                <span className="text-xs font-semibold text-[#73838a]">Nearby Available Bicycles</span>
                <b className="mt-2 block text-3xl font-bold text-[#26784f]">{summary.nearby_available_bicycles ?? 0}</b>
                <span className="mt-1 block text-[11px] text-[#8a9995]">{position ? 'within 5 km radius' : 'across active network'}</span>
              </div>
              <div className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
                <span className="text-xs font-semibold text-[#73838a]">Active Bookings</span>
                <b className="mt-2 block text-3xl font-bold text-[#122b3a]">{summary.active_bookings ?? 0}</b>
                <span className="mt-1 block text-[11px] text-[#8a9995]">reserved or in ride</span>
              </div>
              <div className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
                <span className="text-xs font-semibold text-[#73838a]">My Bicycle Listings</span>
                <b className="mt-2 block text-3xl font-bold text-[#122b3a]">{summary.my_listings ?? 0}</b>
                <span className="mt-1 block text-[11px] text-[#8a9995]">{summary.active_listings ?? 0} active · ${Number(summary.total_earnings || 0).toFixed(2)} earned</span>
              </div>
              <div className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
                <span className="text-xs font-semibold text-[#73838a]">Completed Rides</span>
                <b className="mt-2 block text-3xl font-bold text-[#122b3a]">{summary.completed_rides ?? 0}</b>
                <span className="mt-1 block text-[11px] text-[#8a9995]">Score: {sustainability?.green_mobility_score ?? 0}/1000</span>
              </div>
            </section>

            {/* Nearby Stations + Recent Activity */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-[#122b3a]">Nearby Stations</h2>
                    <p className="text-xs text-[#73838a]">Live capacity and availability</p>
                  </div>
                  <button type="button" onClick={() => { navigateSection('Rent a Bicycle'); setDiscoverMode('stations'); }} className="text-xs font-bold text-[#26784f] hover:underline">
                    Open station map →
                  </button>
                </div>
                <div className="mt-4 space-y-2.5">
                  {!nearbyStations.length ? (
                    <p className="text-xs text-[#73838a]">No active stations found yet.</p>
                  ) : (
                    nearbyStations.map((s) => (
                      <div key={s.id} className="flex items-center justify-between rounded-xl border border-[#edf1ee] bg-[#fafbfa] p-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <strong className="text-xs text-[#122b3a]">{s.name}</strong>
                            <span className="rounded-full bg-[#e8f4ec] px-2 py-0.5 text-[10px] font-bold text-[#26784f]">
                              {s.available_bicycles} avail
                            </span>
                          </div>
                          <span className="text-[11px] text-[#6d7f7c]">
                            Cap {s.assigned_bicycles}/{s.capacity} · {s.distance_m != null ? `${(s.distance_m / 1000).toFixed(1)} km` : 'Enable location for distance'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => { navigateSection('Rent a Bicycle'); setDiscoverMode('stations'); }}
                          className="secondary-button !h-8 !px-3 !text-[11px]"
                        >
                          Select
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
                <h2 className="text-base font-bold text-[#122b3a]">Recent Activity</h2>
                <p className="text-xs text-[#73838a]">Bookings, listings, and report updates</p>
                <div className="mt-4 space-y-2.5">
                  {!recentActivity.length ? (
                    <p className="text-xs text-[#73838a]">No recent activity recorded yet.</p>
                  ) : (
                    recentActivity.map((act) => (
                      <div key={`${act.kind}-${act.id}`} className="flex items-center justify-between rounded-xl border border-[#edf1ee] p-3">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#26784f]">{act.kind}</span>
                          <div className="text-xs font-bold text-[#122b3a]">{act.title}</div>
                          <div className="text-[11px] text-[#6d7f7c]">{act.subtitle}</div>
                        </div>
                        <div className="text-right">
                          <span className="rounded-full bg-[#f3f6f4] px-2 py-0.5 text-[10px] font-bold uppercase text-[#526861]">{act.status}</span>
                          <div className="mt-1 text-[10px] text-[#8a9995]">{new Date(act.occurred_at).toLocaleDateString()}</div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          </div>
        )}

        {/* 2. RENT A BICYCLE */}
        {section === 'Rent a Bicycle' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="eyebrow">DISCOVERY & BOOKING</span>
                <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#122b3a]">Rent a bicycle</h1>
                <p className="text-xs text-[#617775]">Browse platform-managed bicycles. Approved peer-to-peer listings are available through the source filter.</p>
              </div>
              <div className="flex rounded-xl border border-[#dce5e0] bg-white p-1">
                <button
                  type="button"
                  onClick={() => setDiscoverMode('bicycles')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${discoverMode === 'bicycles' ? 'bg-[#26784f] text-white' : 'text-[#55716a]'}`}
                >
                  Bicycles ({discoveredBikes.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDiscoverMode('stations')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${discoverMode === 'stations' ? 'bg-[#26784f] text-white' : 'text-[#55716a]'}`}
                >
                  Stations & Smart Map
                </button>
              </div>
            </div>

            {discoverMode === 'stations' ? (
              <UserStationsPage embedded />
            ) : (
              <>
                <form
                  onSubmit={(e) => { e.preventDefault(); loadDiscovery(); }}
                  className="grid grid-cols-1 gap-3 rounded-2xl border border-[#e2e9e5] bg-white p-4 sm:grid-cols-2 lg:grid-cols-5"
                >
                  <label className="flex items-center gap-2 rounded-lg border border-[#dce5e0] px-3 h-10 text-xs lg:col-span-2">
                    <Search size={15} className="text-[#84928f]" />
                    <input
                      value={discoverFilters.q}
                      onChange={(e) => setDiscoverFilters((f) => ({ ...f, q: e.target.value }))}
                      placeholder="Search bike, brand, station, or area..."
                      className="w-full outline-none"
                    />
                  </label>
                  <select
                    value={discoverFilters.ownershipType}
                    onChange={(e) => setDiscoverFilters((f) => ({ ...f, ownershipType: e.target.value }))}
                    className="h-10 rounded-lg border border-[#dce5e0] bg-white px-3 text-xs"
                  >
                    <option value="platform">Platform inventory</option>
                    <option value="user">Peer-to-peer listings</option>
                  </select>
                  <select
                    value={discoverFilters.bicycleType}
                    onChange={(e) => setDiscoverFilters((f) => ({ ...f, bicycleType: e.target.value }))}
                    className="h-10 rounded-lg border border-[#dce5e0] bg-white px-3 text-xs"
                  >
                    <option value="">All bicycle types</option>
                    <option value="city">City</option><option value="road">Road</option><option value="mountain">Mountain</option>
                    <option value="hybrid">Hybrid</option><option value="electric">Electric</option><option value="folding">Folding</option>
                  </select>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      placeholder="Max rate (platform/km, P2P/hr)"
                      value={discoverFilters.maxPrice}
                      onChange={(e) => setDiscoverFilters((f) => ({ ...f, maxPrice: e.target.value }))}
                      className="h-10 w-full rounded-lg border border-[#dce5e0] px-3 text-xs"
                    />
                    <button type="button" onClick={requestLocation} className="icon-button !h-10 !w-10 shrink-0" title="Sort by my location">
                      <LocateFixed size={15} />
                    </button>
                  </div>
                </form>

                {discoveryError && (
                  <div className="station-alert flex flex-wrap items-center justify-between gap-3" role="alert">
                    <span>{discoveryError}</span>
                    <button type="button" className="secondary-button !h-8 !px-3 !text-xs" onClick={loadDiscovery}>
                      Retry
                    </button>
                  </div>
                )}

                {discoveryLoading ? (
                  <div className="station-empty" role="status">Loading available bicycles...</div>
                ) : discoveryError ? null : !discoveredBikes.length ? (
                  <div className="station-empty">
                    {discoverFilters.ownershipType === 'user'
                      ? 'No approved peer-to-peer listings are available for those filters.'
                      : 'No platform bicycles are currently available for those filters.'}{' '}
                    Try changing the filters or switch to <strong>Stations & Smart Map</strong> to explore station availability.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {discoveredBikes.map((bike) => (
                      <article key={bike.id} className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[#e2e9e5] bg-white shadow-xs transition hover:border-[#56a174]">
                        <div>
                          <div className="relative flex h-44 items-center justify-center overflow-hidden bg-[#edf4ef]">
                            {Array.isArray(bike.images) && bike.images[0] ? (
                              <img
                                src={bike.images[0]}
                                alt={bike.is_sample ? `${bike.name} representative demo photo` : bike.name}
                                loading="lazy"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex flex-col items-center gap-2 text-[#40815c]" aria-label="Bicycle image unavailable">
                                <Bike size={42} strokeWidth={1.4} />
                                <span className="text-[10px] font-semibold uppercase tracking-wider">Photo not provided</span>
                              </div>
                            )}
                            {bike.is_sample && (
                              <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-bold text-[#7b5b13] shadow-sm">
                                Sample bicycle
                              </span>
                            )}
                            {bike.is_sample && bike.images?.[0] && (
                              <span className="absolute bottom-2 right-2 rounded bg-[#122b3a]/80 px-2 py-1 text-[9px] font-semibold text-white">
                                Representative photo
                              </span>
                            )}
                          </div>
                          <div className="p-5">
                          <div className="flex items-start justify-between gap-2">
                            <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                              bike.ownership_type === 'platform' ? 'bg-[#e8f4ec] text-[#26784f]' : 'bg-[#eef2ff] text-[#3730a3]'
                            }`}>
                              {bike.ownership_type === 'platform' ? 'Platform Station' : 'Peer-to-Peer'}
                            </span>
                            <span className="text-xs font-bold text-[#122b3a]">
                              {bike.currency || 'INR'} {Number(bike.ownership_type === 'platform' ? bike.rate_per_km : bike.hourly_price).toFixed(2)}/{bike.ownership_type === 'platform' ? 'km' : 'hr'}
                            </span>
                          </div>
                          <h3 className="mt-3 text-base font-bold text-[#122b3a]">{bike.name}</h3>
                          <p className="text-xs text-[#6d7f7c]">
                            {[bike.brand, bike.model, bike.bicycle_type, bike.condition].filter(Boolean).join(' · ')}
                          </p>
                          <div className="mt-3 flex items-center gap-1.5 text-xs text-[#526861]">
                            <MapPin size={14} className="shrink-0 text-[#26784f]" />
                            <span>{bike.station_name || bike.pickup_location || 'Location unavailable'}{bike.station_address ? ` · ${bike.station_address}` : ''}</span>
                          </div>
                          {bike.distance_m != null && (
                            <div className="mt-1 text-[11px] font-semibold text-[#26784f]">
                              {(bike.distance_m / 1000).toFixed(1)} km away
                            </div>
                          )}
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${
                              bike.status === 'available' ? 'bg-[#e8f4ec] text-[#26784f]' : 'bg-[#fff4e5] text-[#9a5b13]'
                            }`}>
                              {bike.status === 'available' ? 'Available' : bike.status.replace('_', ' ')}
                            </span>
                            {bike.station_is_sample && (
                              <span className="text-[10px] font-semibold text-[#8a6c29]">
                                Sample location
                              </span>
                            )}
                          </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedBike(bike)}
                          className="primary-button mx-5 mb-5 mt-0 !h-9 !text-xs"
                        >
                          {bike.ownership_type === 'platform' ? 'Rent Now' : 'Request to Rent'}
                        </button>
                      </article>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* 3. GIVE ON RENT */}
        {section === 'Give on Rent' && (
          <UserBicyclesPage embedded onNavigateToListings={() => navigateSection('My Listings')} />
        )}

        {/* 4. MY LISTINGS */}
        {section === 'My Listings' && <UserListingsPage embedded />}

        {/* 5. MY BOOKINGS */}
        {section === 'My Bookings' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="eyebrow">BOOKINGS & RIDES</span>
                <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#122b3a]">My Bookings</h1>
              </div>
              <button type="button" className="icon-button" onClick={loadCore}><RefreshCw size={16} /></button>
            </div>

            {!bookings.length ? (
              <div className="station-empty">
                No bookings yet. Go to <strong>Rent a Bicycle</strong> to reserve a platform or peer-to-peer bicycle.
              </div>
            ) : (
              <div className="space-y-3">
                {bookings.map((b) => (
                  <article key={b.id} className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base font-bold text-[#122b3a]">{b.bicycle_name}</h3>
                          <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                            b.status === 'in_ride' ? 'bg-[#e8f4ec] text-[#26784f]' :
                            b.status === 'reserved' ? 'bg-[#eef2ff] text-[#3730a3]' :
                            b.status === 'pending_approval' ? 'bg-[#fff4e5] text-[#9a5b13]' :
                            b.status === 'completed' ? 'bg-[#f3f6f4] text-[#26784f]' :
                            'bg-[#fff0ed] text-[#a34231]'
                          }`}>
                            {b.status.replace('_', ' ')}
                          </span>
                          <span className="rounded-full bg-[#f3f6f4] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#526861]">
                            {b.booking_type}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#617775]">
                          {b.pickup_station || 'Pickup'} → {b.return_station || 'Return'} · Est. {b.estimated_duration_minutes} min · Fare: {b.fare_currency || 'INR'} {Number(b.fare_amount ?? b.estimated_fare ?? 0).toFixed(2)}
                        </p>
                        <small className="text-[11px] text-[#8a9995]">
                          Reserved: {new Date(b.reserved_at).toLocaleString()}
                          {b.expected_return_at && b.status === 'in_ride' ? ` · Expected return: ${new Date(b.expected_return_at).toLocaleTimeString()}` : ''}
                        </small>
                      </div>

                      {b.payment_status && (
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${
                          b.payment_status === 'paid' ? 'bg-[#e8f4ec] text-[#26784f]' : 'bg-[#fff4e5] text-[#9a5b13]'
                        }`}>
                          Payment: {b.payment_status}
                        </span>
                      )}
                    </div>

                    {/* Actions by state */}
                    {b.status === 'pending_approval' && (
                      <div className="mt-3 flex items-center gap-3">
                        <span className="text-xs text-[#9a5b13]">Waiting for bicycle owner to accept your request.</span>
                        <button type="button" disabled={busy} onClick={() => cancelBooking(b.id)} className="secondary-button !h-8 !px-3 !text-xs">
                          Cancel request
                        </button>
                      </div>
                    )}

                    {b.status === 'reserved' && (
                      <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-[#edf1ee] pt-3">
                        <button type="button" onClick={() => setQrModalBookingId(b.id)} className="secondary-button !h-9 !px-3 !text-xs">
                          <QrCode size={14} /> View QR Code
                        </button>
                        <input
                          value={qrInputs[b.id] || ''}
                          onChange={(e) => setQrInputs((p) => ({ ...p, [b.id]: e.target.value }))}
                          placeholder="Enter QR token (e.g. VC-...)"
                          className="h-9 rounded-lg border border-[#dce5e0] px-3 text-xs"
                        />
                        <button type="button" disabled={busy} onClick={() => startRide(b.id)} className="primary-button !h-9 !px-4 !text-xs">
                          Verify QR & Start Ride
                        </button>
                        <button type="button" disabled={busy} onClick={() => cancelBooking(b.id)} className="secondary-button !h-9 !px-3 !text-xs">
                          Cancel
                        </button>
                      </div>
                    )}

                    {b.status === 'in_ride' && (
                      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[#edf1ee] pt-3">
                        {b.booking_type === 'platform' && (
                          <select
                            aria-label="Return station"
                            value={returnStationByBooking[b.id] || b.return_station_id || ''}
                            onChange={(e) => setReturnStationByBooking((v) => ({ ...v, [b.id]: e.target.value }))}
                            className="h-9 rounded-lg border border-[#dce5e0] bg-white px-3 text-xs"
                          >
                            {stations.filter((s) => s.is_active).map((s) => (
                              <option key={s.id} value={s.id}>{s.name} ({s.assigned_count}/{s.capacity})</option>
                            ))}
                          </select>
                        )}
                        <label className="inline-flex items-center gap-1.5 text-xs text-[#526861]">
                          <input
                            type="checkbox"
                            checked={Boolean(maintenanceFlagByBooking[b.id])}
                            onChange={(e) => setMaintenanceFlagByBooking((v) => ({ ...v, [b.id]: e.target.checked }))}
                          />
                          Flag maintenance issue on return
                        </label>
                        <button type="button" disabled={busy} onClick={() => completeReturn(b)} className="primary-button !h-9 !px-4 !text-xs">
                          <CheckCircle2 size={14} /> Complete Return
                        </button>
                      </div>
                    )}

                    {b.status === 'completed' && b.payment_status !== 'paid' && (
                      <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-[#edf1ee] pt-3">
                        {paymentConfig.configured ? (
                          <button type="button" disabled={busy} onClick={() => initiatePayment(b)} className="primary-button !h-8 !px-3 !text-xs">
                            <CreditCard size={14} /> Pay {b.fare_currency || 'INR'} {Number(b.fare_amount ?? b.estimated_fare ?? 0).toFixed(2)} (Razorpay Test)
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#73838a]">
                            Razorpay test checkout requires <code>RAZORPAY_KEY_ID</code> & <code>RAZORPAY_KEY_SECRET</code> in <code>.env</code>.
                          </span>
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 6. REPORTS */}
        {section === 'Reports' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-[#e2e9e5] bg-white p-6">
              <span className="eyebrow">ISSUE REPORTING</span>
              <h2 className="mt-1 text-xl font-bold text-[#122b3a]">Report an issue</h2>
              <p className="mt-1 text-xs text-[#617775]">Report bicycle damage, incorrect availability, or station concerns.</p>

              <form onSubmit={submitReport} className="mt-4 space-y-3">
                <label className="block text-xs font-bold text-[#526861]">
                  Issue Category
                  <select
                    value={reportForm.category}
                    onChange={(e) => setReportForm((p) => ({ ...p, category: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-[#dce5e0] bg-white px-3 text-xs"
                  >
                    <option value="damage">Bicycle damage</option>
                    <option value="unavailable">Bicycle unavailable</option>
                    <option value="incorrect_availability">Incorrect availability count</option>
                    <option value="station_issue">Station-related issue</option>
                    <option value="safety">Safety concern</option>
                    <option value="shortage">Bicycle shortage</option>
                    <option value="other">Other</option>
                  </select>
                </label>

                <label className="block text-xs font-bold text-[#526861]">
                  Station (optional if bicycle selected)
                  <select
                    value={reportForm.stationId}
                    onChange={(e) => setReportForm((p) => ({ ...p, stationId: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-[#dce5e0] bg-white px-3 text-xs"
                  >
                    <option value="">Select station</option>
                    {stations.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} — {s.address}</option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs font-bold text-[#526861]">
                  Bicycle (optional if station selected)
                  <select
                    value={reportForm.bicycleId}
                    onChange={(e) => setReportForm((p) => ({ ...p, bicycleId: e.target.value }))}
                    className="mt-1 h-10 w-full rounded-lg border border-[#dce5e0] bg-white px-3 text-xs"
                  >
                    <option value="">Select bicycle</option>
                    {allBicycles.map((b) => (
                      <option key={b.id} value={b.id}>{b.name} {b.station_name ? `(${b.station_name})` : ''}</option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs font-bold text-[#526861]">
                  Description
                  <textarea
                    required
                    minLength={5}
                    maxLength={2000}
                    rows={4}
                    value={reportForm.description}
                    onChange={(e) => setReportForm((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Describe the issue in detail..."
                    className="mt-1 w-full rounded-lg border border-[#dce5e0] p-3 text-xs"
                  />
                </label>

                <div className="flex items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#dce5e0] bg-[#f7f8f6] px-3 py-2 text-xs font-semibold text-[#24563e]">
                    <Upload size={14} /> {uploadingPhoto ? 'Uploading...' : 'Attach photo'}
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={uploadReportPhoto} disabled={uploadingPhoto} />
                  </label>
                  {reportForm.photoUrl && <span className="text-xs font-semibold text-[#26784f]">Photo attached</span>}
                </div>

                <button type="submit" disabled={busy || uploadingPhoto} className="primary-button w-full !h-10 !text-xs">
                  {busy ? 'Submitting...' : 'Submit Report'}
                </button>
              </form>
            </section>

            <section className="rounded-2xl border border-[#e2e9e5] bg-white p-6">
              <h2 className="text-xl font-bold text-[#122b3a]">Your submitted reports ({reports.length})</h2>
              <div className="mt-4 space-y-3">
                {!reports.length ? (
                  <p className="text-xs text-[#73838a]">No reports submitted yet.</p>
                ) : (
                  reports.map((r) => (
                    <article key={r.id} className="rounded-xl border border-[#e7ece9] p-4 text-xs">
                      <div className="flex items-center justify-between">
                        <strong className="uppercase text-[#122b3a]">{r.category.replace('_', ' ')}</strong>
                        <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          r.status === 'resolved' ? 'bg-[#e8f4ec] text-[#26784f]' :
                          r.status === 'in_progress' ? 'bg-[#eef2ff] text-[#3730a3]' :
                          'bg-[#fff4e5] text-[#9a5b13]'
                        }`}>{r.status.replace('_', ' ')}</span>
                      </div>
                      <p className="mt-1.5 text-[#4f6468]">{r.description}</p>
                      {r.resolution_notes && (
                        <p className="mt-1.5 rounded-lg bg-[#f3f6f4] p-2 text-[#26784f]">
                          Manager note: {r.resolution_notes}
                        </p>
                      )}
                      <div className="mt-2 text-[10px] text-[#8a9995]">
                        {r.station_name ? `Station: ${r.station_name} · ` : ''}{r.bicycle_name ? `Bike: ${r.bicycle_name} · ` : ''}{new Date(r.created_at).toLocaleString()}
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>
          </div>
        )}

        {/* 7. RIDE HISTORY */}
        {section === 'Ride History' && (
          <section className="rounded-2xl border border-[#e2e9e5] bg-white p-6">
            <span className="eyebrow">COMPLETED TRIPS</span>
            <h1 className="mt-1 text-2xl font-bold text-[#122b3a]">Ride History ({rides.length})</h1>
            {!rides.length ? (
              <p className="mt-4 text-xs text-[#73838a]">No completed rides yet.</p>
            ) : (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#e7ece9] text-[10px] uppercase tracking-wider text-[#73838a]">
                    <tr>
                      <th className="py-2.5 pr-4">Bicycle</th>
                      <th className="py-2.5 pr-4">Route</th>
                      <th className="py-2.5 pr-4">Duration</th>
                      <th className="py-2.5 pr-4">Distance</th>
                      <th className="py-2.5 pr-4">Fare</th>
                      <th className="py-2.5 pr-4">CO₂ Avoided</th>
                      <th className="py-2.5">Completed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f1f4f2]">
                    {rides.map((r) => (
                      <tr key={r.id}>
                        <td className="py-3 pr-4 font-bold text-[#122b3a]">{r.bicycle_name}</td>
                        <td className="py-3 pr-4 text-[#526861]">{r.pickup_station || 'P2P'} → {r.dropoff_station || 'P2P'}</td>
                        <td className="py-3 pr-4">{r.duration_minutes ?? 0} min</td>
                        <td className="py-3 pr-4">{Number(r.distance_km || 0).toFixed(2)} km</td>
                        <td className="py-3 pr-4 font-semibold">{r.fare_currency || 'INR'} {Number(r.fare_amount || 0).toFixed(2)}</td>
                        <td className="py-3 pr-4 font-semibold text-[#26784f]">{Number(r.co2_saved_kg || 0).toFixed(2)} kg</td>
                        <td className="py-3 text-[#73838a]">{r.actual_dropoff_time ? new Date(r.actual_dropoff_time).toLocaleString() : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* 8. GREEN MOBILITY */}
        {section === 'Green Mobility' && (
          <div className="space-y-6">
            <div>
              <span className="eyebrow">SUSTAINABILITY IMPACT</span>
              <h1 className="mt-1 text-2xl font-bold text-[#122b3a]">Green Mobility Score</h1>
            </div>

            <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
                <span className="text-xs font-semibold text-[#73838a]">Completed Rides</span>
                <b className="mt-2 block text-3xl font-bold text-[#122b3a]">{sustainability?.total_rides ?? 0}</b>
              </div>
              <div className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
                <span className="text-xs font-semibold text-[#73838a]">Cycling Distance</span>
                <b className="mt-2 block text-3xl font-bold text-[#122b3a]">{Number(sustainability?.total_distance_km || 0).toFixed(2)} km</b>
              </div>
              <div className="rounded-2xl border border-[#e2e9e5] bg-white p-5">
                <span className="text-xs font-semibold text-[#73838a]">Est. CO₂ Avoided</span>
                <b className="mt-2 block text-3xl font-bold text-[#26784f]">{Number(sustainability?.total_co2_saved_kg || 0).toFixed(2)} kg</b>
              </div>
              <div className="rounded-2xl border border-[#dce8e0] bg-[#e9f5ed] p-5">
                <span className="text-xs font-semibold text-[#21633e]">Green Mobility Score</span>
                <b className="mt-2 block text-3xl font-bold text-[#26784f]">{sustainability?.green_mobility_score ?? 0} / 1000</b>
              </div>
            </section>

            <section className="rounded-2xl border border-[#e2e9e5] bg-white p-6">
              <h2 className="text-base font-bold text-[#122b3a]">Recent Ride Distance & Carbon Impact</h2>
              {!sustainabilityChartData.length ? (
                <p className="mt-3 text-xs text-[#73838a]">Complete your first ride to view your personal sustainability chart.</p>
              ) : (
                <div className="mt-4 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={sustainabilityChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#edf1ee" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="distanceKm" name="Distance (km)" fill="#26784f" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="co2Kg" name="Est. CO₂ avoided (kg)" fill="#efc86e" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-[#e2e9e5] bg-white p-5 text-xs text-[#526861]">
              <div className="flex items-center gap-2 font-bold text-[#122b3a]">
                <Leaf size={16} className="text-[#26784f]" /> Emission Factor & Methodology
              </div>
              <p className="mt-2 leading-relaxed">
                {sustainability?.methodology?.note || 'Assumes 65% of short urban bicycle trips replace motorized urban transport (cars, scooters, ride-hail) at a blended 0.185 kg CO₂/km baseline, yielding 0.12 kg CO₂ avoided per km cycled. Not every bicycle trip replaces a private car journey.'}
              </p>
            </section>
          </div>
        )}

        {/* 9. PROFILE */}
        {section === 'Profile' && (
          <div className="max-w-2xl">
            <section className="rounded-2xl border border-[#e2e9e5] bg-white p-6">
              <span className="eyebrow">ACCOUNT PROFILE</span>
              <h2 className="mt-1 text-xl font-bold text-[#122b3a]">Your details</h2>
              <form onSubmit={saveProfile} className="mt-4 space-y-3">
                <label className="block text-xs font-bold text-[#526861]">
                  Full Name
                  <input value={profileName} onChange={(e) => setProfileName(e.target.value)} required minLength={1} maxLength={100} className="mt-1 h-10 w-full rounded-lg border border-[#dce5e0] px-3 text-xs" />
                </label>
                <label className="block text-xs font-bold text-[#526861]">
                  Email (optional)
                  <input type="email" value={profileEmail} onChange={(e) => setProfileEmail(e.target.value)} maxLength={254} className="mt-1 h-10 w-full rounded-lg border border-[#dce5e0] px-3 text-xs" />
                </label>
                <label className="block text-xs font-bold text-[#526861]">
                  Registered Phone
                  <input value={user.phone_e164} readOnly className="mt-1 h-10 w-full rounded-lg border border-[#e7ece9] bg-[#f7f8f6] px-3 text-xs text-[#617775]" />
                </label>
                <button type="submit" disabled={busy} className="primary-button !h-10 !text-xs">
                  {busy ? 'Saving...' : 'Save profile'}
                </button>
              </form>
            </section>
          </div>
        )}

        {section === 'Settings' && (
          <div className="max-w-3xl space-y-4">
            <section className="rounded-2xl border border-[#e2e9e5] bg-white p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="eyebrow">SECURITY</span>
                  <h1 className="mt-1 text-xl font-bold text-[#122b3a]">Account security</h1>
                  <p className="mt-1 text-xs text-[#617775]">Review sessions connected to your VeloCity account.</p>
                </div>
                <button type="button" onClick={() => setConfirmRevokeSessions(true)} disabled={busy || sessionsLoading || !sessions.some((session) => !session.revoked_at)} className="secondary-button !h-9 !px-3 !text-xs">
                  <ShieldCheck size={14} /> Revoke all sessions
                </button>
              </div>
              <div className="mt-4 space-y-2">
                {sessionsLoading ? (
                  <p className="station-empty" role="status">Loading account sessions…</p>
                ) : sessionsError ? (
                  <div className="space-y-2">
                    <div className="station-alert" role="alert">{sessionsError}</div>
                    <button type="button" onClick={loadSessions} className="secondary-button !h-9 !text-xs"><RefreshCw size={14} /> Retry</button>
                  </div>
                ) : !sessions.length ? (
                  <p className="station-empty">No account sessions found.</p>
                ) : (
                  sessions.map((s) => (
                    <div key={s.id} className="rounded-xl border border-[#edf1ee] p-3 text-xs">
                      <div className="flex flex-wrap justify-between gap-2 font-bold text-[#122b3a]">
                        <span className="max-w-full truncate sm:max-w-[70%]">{s.user_agent || 'Web session'}</span>
                        <span className={s.revoked_at ? 'text-[#a34231]' : 'text-[#26784f]'}>{s.revoked_at ? 'Revoked' : 'Active'}</span>
                      </div>
                      <div className="mt-1 text-[10px] text-[#8a9995]">
                        Created: {new Date(s.created_at).toLocaleString()} · Expires: {new Date(s.expires_at).toLocaleDateString()}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        )}
      </div>

      {selectedBike && (
        <BikeDetailModal
          bicycle={selectedBike}
          stations={stations}
          onClose={() => setSelectedBike(null)}
          onBooked={async (booking) => {
            setSelectedBike(null);
            setNotice(
              booking.status === 'pending_approval'
                ? 'Rental request sent to owner! You will be notified once accepted.'
                : `Bicycle reserved! Use QR code ${booking.qr_token} to unlock.`
            );
            navigateSection('My Bookings');
            await loadCore();
            await loadDiscovery();
          }}
        />
      )}

      {qrModalBookingId && (
        <QrModal bookingId={qrModalBookingId} onClose={() => setQrModalBookingId(null)} />
      )}
      <ConfirmDialog
        open={confirmRevokeSessions}
        title="Revoke all account sessions?"
        description="This signs you out on all devices, including this one. You will need to sign in again."
        confirmLabel="Revoke sessions"
        destructive
        busy={busy}
        onCancel={() => setConfirmRevokeSessions(false)}
        onConfirm={revokeAllSessions}
      />
    </DashboardShell>
  );
}
