import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import ArrowRight from 'lucide-react/dist/esm/icons/arrow-right.js';
import Bike from 'lucide-react/dist/esm/icons/bike.js';
import CheckCircle2 from 'lucide-react/dist/esm/icons/circle-check.js';
import Leaf from 'lucide-react/dist/esm/icons/leaf.js';
import LoaderCircle from 'lucide-react/dist/esm/icons/loader-circle.js';
import MapPin from 'lucide-react/dist/esm/icons/map-pin.js';
import ShieldCheck from 'lucide-react/dist/esm/icons/shield-check.js';
import { api, getApiHealth, setAccessToken } from './lib/api.js';
import { ManagerStationsPage, UserStationsPage } from './features/stations/StationsPages.jsx';
import './service.css';

const AuthContext = createContext(null);
const useAuth = () => useContext(AuthContext);

function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [serviceIssue, setServiceIssue] = useState('');
  useEffect(() => {
    getApiHealth().then((health) => {
      if (!health.dependencies?.postgres || !health.dependencies?.redis) {
        const missing = [!health.dependencies?.postgres && 'PostgreSQL', !health.dependencies?.redis && 'Redis'].filter(Boolean).join(' and ');
        setServiceIssue(`Sign in is unavailable because ${missing} ${missing.includes(' and ') ? 'are' : 'is'} not running.`);
      }
    }).catch(() => setServiceIssue('Cannot reach the VeloCity API. Start the API server and try again.'));
    api('/auth/token/refresh')
      .then((session) => { setAccessToken(session.accessToken); setUser(session.user); })
      .catch(() => { setAccessToken(null); setUser(null); })
      .finally(() => setLoading(false));
  }, []);
  const value = useMemo(() => ({ user, setUser, loading, serviceIssue }), [user, loading, serviceIssue]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function Brand() {
  return <Link to="/" className="brand"><span className="brand-icon"><Bike size={21}/></span> VeloCity</Link>;
}

function LandingPage() {
  const { user, loading } = useAuth();
  return <main className="landing">
    <header className="landing-nav"><Brand/><nav aria-label="Account navigation">
      {!loading && user ? <Link className="nav-primary" to={user.role === 'manager' ? '/manager/dashboard' : '/dashboard'}>Go to dashboard <ArrowRight size={15}/></Link> : <>
        <Link className="nav-login" to="/login">Login</Link><Link className="nav-signup" to="/signup">Sign Up</Link><Link className="nav-manager" to="/manager/login"><ShieldCheck size={15}/> Manager Login</Link>
      </>}
    </nav></header>
    <section className="landing-hero"><div className="hero-copy"><span className="eyebrow"><span className="live-dot"/> SMART URBAN MOBILITY</span><h1>Good rides make<br/>great <em>neighbourhoods.</em></h1><p>Find a bicycle around the corner, share the one in your garage, and help your city move a little greener.</p><div className="hero-buttons"><Link className="primary-button" to="/signup">Get started <ArrowRight size={17}/></Link><Link className="hero-login" to="/login">Already a member? Log in</Link></div><div className="hero-footnote"><CheckCircle2 size={16}/> One account to ride and rent out</div></div><div className="hero-art" aria-hidden="true"><div className="sun-orbit"/><div className="art-label label-top"><MapPin size={14}/> YOUR NEIGHBOURHOOD</div><div className="bike-illustration"><span className="wheel wheel-back"/><span className="wheel wheel-front"/><span className="bike-frame frame-a"/><span className="bike-frame frame-b"/><span className="bike-frame frame-c"/><span className="bike-frame frame-d"/><span className="bike-frame frame-e"/><span className="bike-frame frame-f"/><span className="bike-frame frame-g"/><span className="bike-frame frame-h"/><span className="bike-frame frame-i"/><span className="bike-frame frame-j"/></div><div className="art-card"><span className="art-card-icon"><Bike size={17}/></span><span><b>Your next ride</b><small>is closer than you think</small></span><span className="art-arrow"><ArrowRight size={15}/></span></div><div className="art-label label-bottom"><Leaf size={14}/> LOWER IMPACT, EVERY DAY</div></div></section>
    <section className="landing-benefits"><div><span className="benefit-icon"><MapPin size={18}/></span><b>Ride close by</b><small>Find bicycles near home, work, and your daily stops.</small></div><div><span className="benefit-icon"><Bike size={18}/></span><b>Share your bicycle</b><small>Earn from a bike that would otherwise sit unused.</small></div><div><span className="benefit-icon"><Leaf size={18}/></span><b>Move more sustainably</b><small>Make each short trip a lighter one for your city.</small></div></section>
    <footer className="landing-footer">VELOCITY <span>SMART BICYCLES. SMARTER NEIGHBOURHOODS. GREENER CITIES.</span></footer>
  </main>;
}

function AuthPage({ kind }) {
  const isManager = kind === 'manager';
  const purpose = kind === 'signup' ? 'signup' : 'login';
  const navigate = useNavigate();
  const auth = useAuth();
  const [step, setStep] = useState('details');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (auth.loading) return <PageLoading/>;
  if (auth.user) return <Navigate to={auth.user.role === 'manager' ? '/manager/dashboard' : '/dashboard'} replace/>;

  async function submit(event) {
    event.preventDefault(); setError(''); setNotice(''); setBusy(true);
    try {
      if (isManager) {
        const result = await api('/auth/manager/login', { method: 'POST', body: JSON.stringify({ email, password }) });
        setAccessToken(result.accessToken); auth.setUser(result.user); navigate('/manager/dashboard', { replace: true });
      } else if (step === 'details') {
        const result = await api('/auth/otp/request', { method: 'POST', body: JSON.stringify({ phone, purpose }) });
        setStep('verify'); setNotice(result.developmentCode ? `Demo code: ${result.developmentCode}. It expires in 5 minutes.` : 'A verification code has been sent to your phone.');
      } else {
        const result = await api('/auth/otp/verify', { method: 'POST', body: JSON.stringify({ phone, code, purpose, ...(purpose === 'signup' ? { displayName: name } : {}) }) });
        setAccessToken(result.accessToken); auth.setUser(result.user); navigate('/dashboard', { replace: true });
      }
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  const title = isManager ? 'Manager Login' : purpose === 'signup' ? 'Create your account' : 'Welcome back';
  const subtitle = isManager ? 'Sign in to manage bicycles, stations, and city demand.' : purpose === 'signup' ? 'Create one account to rent bicycles and share your own.' : 'Log in with the phone number on your VeloCity account.';
  return <main className="auth-layout">
    <section className="auth-story"><Brand/><div className="story-copy"><span className="eyebrow">MOVE WITH YOUR CITY</span><h1>Better rides.<br/>Brighter streets.</h1><p>Find a bicycle nearby, share one you own, and make everyday journeys a little greener.</p><div className="story-points"><span><MapPin size={16}/> Bikes close to home</span><span><Leaf size={16}/> Greener daily travel</span></div></div><div className="story-footer">SMART BICYCLES. SMARTER NEIGHBOURHOODS. GREENER CITIES.</div></section>
    <section className="auth-panel"><div className="auth-top"><Link to="/" className="back-home">← Back to home</Link><Link to={isManager ? '/login' : '/manager/login'}>{isManager ? 'User login' : 'Manager Login'} <ArrowRight size={14}/></Link></div><form className="auth-form" onSubmit={submit}>
      <div className="form-icon">{isManager ? <ShieldCheck/> : <Bike/>}</div><h2>{step === 'verify' ? 'Verify your number' : title}</h2><p>{step === 'verify' ? `Enter the 6-digit code sent to ${phone}.` : subtitle}</p>
      {auth.serviceIssue && <div className="service-warning" role="status">{auth.serviceIssue} Start PostgreSQL and Redis, then retry.</div>}
      {isManager ? <><label>Manager email<input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@velocity.city" required maxLength={254}/></label><label>Password<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required maxLength={200}/></label></> : step === 'details' ? <>
        {purpose === 'signup' && <label>Your name<input autoComplete="name" value={name} onChange={e=>setName(e.target.value)} placeholder="Alex Morgan" required minLength={1} maxLength={100}/></label>}
        <label>Phone number<input type="tel" autoFocus autoComplete="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+1 555 555 0100" required pattern="\+?[1-9][0-9\s()\-]{7,18}" title="Enter a valid international phone number, including country code."/></label>
      </> : <label>6-digit code<input autoFocus inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g, '').slice(0,6))} placeholder="000000" required pattern="[0-9]{6}"/></label>}
      {notice && <div className="notice" role="status">{notice}</div>}{error && <div className="error" role="alert">{error}</div>}
      <button className="primary-button" disabled={busy}>{busy ? <><LoaderCircle className="spin" size={17}/> Please wait…</> : <>{isManager ? 'Sign in to dashboard' : step === 'verify' ? 'Verify and continue' : purpose === 'signup' ? 'Create account' : 'Send login code'} <ArrowRight size={17}/></>}</button>
      {!isManager && step === 'verify' && <button type="button" className="link-button" disabled={busy} onClick={()=>{setStep('details');setCode('');setNotice('');setError('');}}>Change phone number</button>}
      <div className="secure-note"><ShieldCheck size={15}/> Your details are protected</div>
      {!isManager && step === 'details' && <div className="auth-switch">{purpose === 'signup' ? <>Already have an account? <Link to="/login">Log in</Link></> : <>New to VeloCity? <Link to="/signup">Create an account</Link></>}</div>}
      {isManager && <div className="auth-switch manager-note">Manager accounts are provisioned by an administrator. There is no public manager sign-up.</div>}
    </form><div className="auth-bottom">By continuing, you agree to our Terms of Service and Privacy Policy.</div></section>
  </main>;
}

function PageLoading() { return <main className="page-loading"><LoaderCircle className="spin"/><span>Restoring your secure session…</span></main>; }

function ProtectedRoute({ role }) {
  const { user, loading } = useAuth();
  if (loading) return <PageLoading/>;
  if (!user) return <Navigate to={role === 'manager' ? '/manager/login' : '/login'} replace/>;
  if (user.role !== role) return <Navigate to={user.role === 'manager' ? '/manager/dashboard' : '/dashboard'} replace/>;
  return <Dashboard user={user} manager={role === 'manager'}/>;
}

function ProtectedStationsRoute({ role }) {
  const { user, loading } = useAuth();
  if (loading) return <PageLoading/>;
  if (!user) return <Navigate to={role === 'manager' ? '/manager/login' : '/login'} replace/>;
  if (user.role !== role) return <Navigate to={user.role === 'manager' ? '/manager/dashboard' : '/dashboard'} replace/>;
  return role === 'manager' ? <ManagerStationsPage/> : <UserStationsPage/>;
}

function Dashboard({ user, manager }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const [section, setSection] = useState('Home');
  const [bookings, setBookings] = useState([]);
  const [reports, setReports] = useState([]);
  const [category, setCategory] = useState('other');
  const [description, setDescription] = useState('');
  const [reportError, setReportError] = useState('');
  const [reportNote, setReportNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!manager) api('/bookings/mine').then((r) => setBookings(r.bookings)).catch(() => {});
    if (!manager) api('/bookings/reports/mine').then((r) => setReports(r.reports)).catch(() => {});
  }, [manager]);
  async function signOut() {
    try { await api('/auth/logout', { method: 'POST' }); }
    finally { setAccessToken(null); auth.setUser(null); navigate('/', { replace: true }); }
  }
  const userSections = ['Home','Rent a Bicycle','Give on Rent','My Bookings','My Listings','Reports','Ride History','Green Mobility','Profile'];
  async function sendReport(event) { event.preventDefault(); setBusy(true);setReportError('');setReportNote(''); try { await api('/bookings/reports',{method:'POST',body:JSON.stringify({category,description})});setDescription('');setReportNote('Report submitted.');const r=await api('/bookings/reports/mine');setReports(r.reports); } catch(e){setReportError(e.message);} finally{setBusy(false);} }
  const active=bookings.filter(b=>['reserved','in_ride'].includes(b.status));
  return <main className="dashboard"><header className="dash-nav"><Brand/><nav className="dash-links">{!manager&&userSections.map(item=><button key={item} className={section===item?'active':''} onClick={()=>setSection(item)}>{item}</button>)}</nav><span className="user-chip">{manager ? user.email : user.display_name} <small>{manager ? 'MANAGER' : 'MEMBER'}</small></span></header>
  {manager ? <><section className="welcome"><span className="eyebrow">OPERATIONS CENTER</span><h1>Welcome to fleet operations.</h1><p>Manage stations, inventory, and availability.</p><Link className="primary-button" to="/manager/stations"><MapPin size={17}/> Manage stations <ArrowRight size={17}/></Link></section></> : <>
    {section==='Home'&&<><section className="welcome"><span className="eyebrow">YOUR CITY, IN MOTION</span><h1>Good to have you here, {user.display_name.split(' ')[0]}.</h1><p>Your next ride is closer than you think.</p><div className="actions"><Link className="primary-button" to="/stations"><MapPin size={17}/> Find a bicycle <ArrowRight size={17}/></Link><button className="secondary-button" onClick={()=>setSection('Give on Rent')}><Bike size={17}/> Give my bicycle on rent</button></div></section><section className="coming-card"><div className="coming-icon"><Leaf/></div><div><span className="eyebrow">YOUR NEXT RIDE</span><h2>Explore bicycle stations nearby</h2><p>See live platform bicycle counts, compare nearby pickup points, and choose a return station.</p></div></section><section className="coming-card"><div><span className="eyebrow">ACTIVE TRIPS</span><h2>{active.length} active bookings</h2><p>Counts are based on your saved bookings.</p><button className="link-button" onClick={()=>setSection('My Bookings')}>View bookings</button></div></section></>}
    {section==='Rent a Bicycle'&&<section className="welcome"><h1>Find a bicycle</h1><p>Browse nearby platform stations and current bicycle availability.</p><Link className="primary-button" to="/stations"><MapPin size={17}/> Browse stations</Link></section>}
    {section==='Give on Rent'&&<section className="welcome"><h1>Give your bicycle on rent</h1><p>Owner bicycle listing and approval workflow is coming in a later phase.</p></section>}
    {section==='My Listings'&&<section className="welcome"><h1>My listings</h1><p>You have no owner listings yet. Listing submission will be added in a later phase.</p></section>}
    {section==='My Bookings'&&<section className="welcome"><h1>My bookings</h1>{bookings.length?bookings.map(b=><article className="coming-card" key={b.id}><div><b>{b.bicycle_name}</b><p>{b.pickup_station||'Pickup'} → {b.return_station||'Return'} · {b.status}</p><small>{new Date(b.reserved_at).toLocaleString()}</small></div></article>):<p>No bookings yet.</p>}</section>}
    {section==='Ride History'&&<section className="welcome"><h1>Ride history</h1>{bookings.filter(b=>b.status==='completed').length?bookings.filter(b=>b.status==='completed').map(b=><article className="coming-card" key={b.id}><div><b>{b.bicycle_name}</b><p>{b.pickup_station||'Pickup'} → {b.return_station||'Return'}</p><small>Completed {b.completed_at?new Date(b.completed_at).toLocaleString():'—'}</small></div></article>):<p>No completed rides yet.</p>}</section>}
    {section==='Reports'&&<section className="welcome"><h1>Report an issue</h1><p>Safety and damage reports mark the bicycle for maintenance automatically.</p><form className="auth-form" onSubmit={sendReport}><label>Issue type<select value={category} onChange={e=>setCategory(e.target.value)}><option value="other">Other</option><option value="damage">Damage</option><option value="safety">Safety concern</option><option value="shortage">Bicycle shortage</option></select></label><label>Description<textarea value={description} onChange={e=>setDescription(e.target.value)} minLength={5} maxLength={2000} required rows={4}/></label>{reportError&&<div className="error" role="alert">{reportError}</div>}{reportNote&&<div className="notice" role="status">{reportNote}</div>}<button className="primary-button" disabled={busy}>{busy?'Submitting…':'Submit report'}</button></form><h2>Your reports</h2>{reports.length?reports.map(r=><article className="coming-card" key={r.id}><div><b>{r.category}</b><p>{r.description}</p><small>{r.status} · {new Date(r.created_at).toLocaleString()}</small></div></article>):<p>No reports submitted.</p>}</section>}
    {section==='Green Mobility'&&<section className="welcome"><h1>Green Mobility</h1><p>You have {bookings.filter(b=>b.status==='completed').length} completed platform rides recorded. Carbon savings will appear when trip distance is captured.</p></section>}
    {section==='Profile'&&<section className="welcome"><h1>Your profile</h1><p>{user.display_name}</p><p>{user.phone_e164}</p><p>Role: {user.role}</p></section>}
  </>}
  <button className="text-button" onClick={signOut}>Sign out</button></main>;
}

export default function App() {
  return <AuthProvider><Routes>
    <Route path="/" element={<LandingPage/>}/>
    <Route path="/login" element={<AuthPage kind="login"/>}/>
    <Route path="/signup" element={<AuthPage kind="signup"/>}/>
    <Route path="/manager/login" element={<AuthPage kind="manager"/>}/>
    <Route path="/dashboard" element={<ProtectedRoute role="user"/>}/>
    <Route path="/manager/dashboard" element={<ProtectedRoute role="manager"/>}/>
    <Route path="/stations" element={<ProtectedStationsRoute role="user"/>}/>
    <Route path="/manager/stations" element={<ProtectedStationsRoute role="manager"/>}/>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Routes></AuthProvider>;
}
