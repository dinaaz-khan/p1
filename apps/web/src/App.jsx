import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import ArrowRight from 'lucide-react/dist/esm/icons/arrow-right.js';
import Bike from 'lucide-react/dist/esm/icons/bike.js';
import CheckCircle2 from 'lucide-react/dist/esm/icons/circle-check.js';
import Eye from 'lucide-react/dist/esm/icons/eye.js';
import EyeOff from 'lucide-react/dist/esm/icons/eye-off.js';
import Leaf from 'lucide-react/dist/esm/icons/leaf.js';
import LoaderCircle from 'lucide-react/dist/esm/icons/loader-circle.js';
import MapPin from 'lucide-react/dist/esm/icons/map-pin.js';
import ShieldCheck from 'lucide-react/dist/esm/icons/shield-check.js';
import { Brand } from './components/Brand.jsx';
import { api, getApiHealth, setAccessToken } from './lib/api.js';
import { ManagerStationsPage, UserStationsPage, ManagerBicyclesPage } from './features/stations/StationsPages.jsx';
import { ManagerListingsPage } from './features/listings/ManagerListingsPage.jsx';
import { JudgeManagerDashboard, ManagerDashboard } from './features/manager/ManagerDashboard.jsx';
import { UserDashboard } from './features/user/UserDashboard.jsx';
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

    api('/auth/token/refresh', { method: 'POST' })
      .then((session) => {
        setAccessToken(session.accessToken);
        setUser(session.user);
      })
      .catch(() => {
        setAccessToken(null);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const value = useMemo(() => ({ user, setUser, loading, serviceIssue }), [user, loading, serviceIssue]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function LandingPage() {
  const { user, loading } = useAuth();
  const [reducedMotion, setReducedMotion] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const videoRef = useRef(null);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => setReducedMotion(preference.matches);
    updatePreference();
    preference.addEventListener('change', updatePreference);
    return () => preference.removeEventListener('change', updatePreference);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || reducedMotion || videoFailed) return undefined;
    video.play().then(() => setVideoPlaying(true)).catch(() => setVideoPlaying(false));
    return () => video.pause();
  }, [reducedMotion, videoFailed]);

  async function toggleHeroVideo() {
    const video = videoRef.current;
    if (!video || videoFailed) return;
    if (video.paused) {
      try {
        await video.play();
      } catch {
        setVideoPlaying(false);
      }
    } else {
      video.pause();
    }
  }

  const findBicyclePath = user?.role === 'manager' ? '/manager/bicycles' : user ? '/dashboard/find' : '/login';
  const stationsPath = user?.role === 'manager' ? '/manager/stations' : user ? '/stations' : '/login';
  const findBicycleLabel = user?.role === 'manager' ? 'Manage bicycles' : 'Find a Bicycle';

  return (
    <main className={`landing${reducedMotion ? ' landing-reduced-motion' : ''}`}>
      <header className="landing-nav">
        <Brand />
        <nav aria-label="Account navigation">
          {!loading && user ? (
            <Link className="nav-primary" to={user.role === 'manager' ? '/manager/dashboard' : '/dashboard'}>
              Go to dashboard <ArrowRight size={15} />
            </Link>
          ) : (
            <>
              <Link className="nav-login" to="/login">Login</Link>
              <Link className="nav-signup" to="/signup">Sign Up</Link>
              <Link className="nav-manager" to="/manager/login"><ShieldCheck size={15} /> Manager Login</Link>
            </>
          )}
        </nav>
      </header>
      <section className="landing-hero" aria-labelledby="landing-hero-title">
        {!videoFailed && (
          <video
            ref={videoRef}
            className="hero-video"
            autoPlay={!reducedMotion}
            muted
            loop
            playsInline
            preload="none"
            poster="/velocity-hero-poster.svg"
            aria-hidden="true"
            onPlay={() => setVideoPlaying(true)}
            onPause={() => setVideoPlaying(false)}
            onError={() => setVideoFailed(true)}
          >
            <source src="/velocity-home.mp4" type="video/mp4" />
          </video>
        )}
        <div className="landing-hero-overlay" />
        <div className="landing-hero-content">
          <span className="eyebrow"><span className="live-dot" /> SMART URBAN MOBILITY</span>
          <h1 id="landing-hero-title">Move Smarter.<br />Ride <em>Greener.</em></h1>
          <p>Discover nearby bicycles, book your ride and experience a smarter, more sustainable way to travel.</p>
          <div className="hero-buttons">
            <Link className="primary-button" to={findBicyclePath}>{findBicycleLabel} <ArrowRight size={17} /></Link>
            <a className="hero-explore" href="#how-it-works">Explore VeloCity <ArrowRight size={16} /></a>
          </div>
          {!videoFailed && (
            <button className="hero-video-toggle" type="button" onClick={toggleHeroVideo}>
              {videoPlaying ? 'Pause film' : 'Watch film'}
            </button>
          )}
        </div>
      </section>

      <section className="landing-section how-section" id="how-it-works">
        <div className="section-heading">
          <span className="eyebrow">A BETTER WAY TO GET AROUND</span>
          <h2>One simple ride at a time.</h2>
          <p>Find a bike, book through VeloCity, and get moving.</p>
        </div>
        <div className="how-steps">
          <article><span>01</span><MapPin size={21} /><h3>Find your ride</h3><p>Browse platform bicycles and discover active stations on the map.</p></article>
          <article><span>02</span><Bike size={21} /><h3>Book with confidence</h3><p>Review the ride details and confirm your bicycle booking in the app.</p></article>
          <article><span>03</span><CheckCircle2 size={21} /><h3>Ride and return</h3><p>Start your ride with its QR flow, then complete your return in VeloCity.</p></article>
        </div>
      </section>

      <section className="landing-section station-section">
        <div className="section-copy">
          <span className="eyebrow">STATION DISCOVERY</span>
          <h2>Your next stop, mapped.</h2>
          <p>Explore registered bicycle stations, check availability, and use the interactive map to find a convenient pickup point.</p>
          <Link className="section-link" to={stationsPath}>
            {user?.role === 'manager' ? 'Manage stations' : 'Find nearby stations'} <ArrowRight size={16} />
          </Link>
        </div>
        <div className="station-visual" aria-hidden="true">
          <span className="map-path map-path-one" /><span className="map-path map-path-two" />
          <span className="map-pin pin-one"><MapPin size={18} /></span>
          <span className="map-pin pin-two"><MapPin size={18} /></span>
          <span className="map-pin pin-three"><MapPin size={18} /></span>
          <span className="map-label">Illustrative map preview</span>
        </div>
      </section>

      <section className="landing-section share-section">
        <div className="section-heading">
          <span className="eyebrow">RIDE OR SHARE</span>
          <h2>One account. Two ways to roll.</h2>
          <p>Use VeloCity to find a bicycle or submit your own for review.</p>
        </div>
        <div className="share-grid">
          <article className="feature-panel">
            <span className="feature-icon"><Bike size={22} /></span>
            <h3>Rent a bicycle</h3>
            <p>Browse platform inventory and approved peer-to-peer listings, then book in the app.</p>
            <Link className="section-link" to={findBicyclePath}>{findBicycleLabel} <ArrowRight size={16} /></Link>
          </article>
          <article className="feature-panel">
            <span className="feature-icon"><ArrowRight size={22} /></span>
            <h3>List your bicycle</h3>
            <p>Submit your bicycle for listing review and manage it alongside your bookings.</p>
            <Link className="section-link" to={user ? (user.role === 'manager' ? '/manager/dashboard' : '/dashboard/give') : '/signup'}>
              {user ? (user.role === 'manager' ? 'Open manager dashboard' : 'Give my bicycle on rent') : 'Create an account'} <ArrowRight size={16} />
            </Link>
          </article>
        </div>
      </section>

      <section className="landing-section insight-section">
        <article className="insight-panel">
          <span className="eyebrow">FOR CITY OPERATIONS</span>
          <h2>See demand more clearly.</h2>
          <p>Manager analytics summarize historical booking activity and provide deterministic demand estimates. They are operational insights, not live predictions.</p>
          <Link className="section-link" to="/manager/analytics/demand">Manager analytics <ArrowRight size={16} /></Link>
        </article>
        <article className="insight-panel impact-panel">
          <span className="eyebrow">YOUR RIDE IMPACT</span>
          <h2>Track the difference you make.</h2>
          <p>Completed rides contribute to your ride history and estimated Green Mobility score in your account.</p>
          <Link className="section-link" to={user?.role === 'manager' ? '/manager/sustainability' : user ? '/dashboard/mobility' : '/login'}>
            {user?.role === 'manager' ? 'Sustainability analytics' : 'Explore Green Mobility'} <ArrowRight size={16} />
          </Link>
        </article>
      </section>

      <section className="landing-cta">
        <span className="eyebrow">START YOUR NEXT RIDE</span>
        <h2>A smarter trip starts here.</h2>
        <p>Sign in to find bicycles, explore stations, or share your own.</p>
        <Link className="primary-button" to={user ? findBicyclePath : '/signup'}>{user ? findBicycleLabel : 'Get started'} <ArrowRight size={17} /></Link>
      </section>

      <footer className="landing-footer">
        <Brand />
        <span>SMART BICYCLES. SMARTER NEIGHBOURHOODS. GREENER CITIES.</span>
        <nav aria-label="Footer navigation">
          <Link to="/login">Login</Link><Link to="/signup">Sign up</Link><Link to="/manager/login">Manager login</Link>
        </nav>
      </footer>
    </main>
  );
}

function AuthPage({ kind }) {
  const isManager = kind === 'manager';
  const purpose = kind === 'signup' ? 'signup' : 'login';
  const judgeDemoLoginEnabled = import.meta.env.VITE_JUDGE_DEMO_LOGIN === 'true';
  const judgeManagerDemoLoginEnabled = import.meta.env.VITE_JUDGE_MANAGER_DEMO_LOGIN === 'true';
  const navigate = useNavigate();
  const auth = useAuth();
  const [step, setStep] = useState('details'); // 'details' | 'verify' | 'manager_2fa'
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [judgeDemoMode, setJudgeDemoMode] = useState(false);
  const [judgeManagerDemoMode, setJudgeManagerDemoMode] = useState(false);
  const [challengeToken, setChallengeToken] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (auth.loading) return <PageLoading />;
  if (auth.user) return <Navigate to={auth.user.role === 'manager' ? '/manager/dashboard' : '/dashboard'} replace />;

  async function submit(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (isManager && step === 'details' && judgeManagerDemoMode) {
        const result = await api('/auth/judge/manager-demo-login', { method: 'POST', body: JSON.stringify({ email, password }) });
        setAccessToken(result.accessToken);
        auth.setUser(result.user);
        navigate('/manager/dashboard', { replace: true });
      } else if (isManager && step === 'details') {
        const result = await api('/auth/manager/login', { method: 'POST', body: JSON.stringify({ email, password }) });
        if (result.requiresTwoFactor) {
          setChallengeToken(result.challengeToken);
          setStep('manager_2fa');
          setNotice(result.developmentCode ? `Demo 2FA code: ${result.developmentCode}. Expires in 5 minutes.` : 'Enter your 6-digit 2FA verification code.');
          return;
        }
        setAccessToken(result.accessToken);
        auth.setUser(result.user);
        navigate('/manager/dashboard', { replace: true });
      } else if (isManager && step === 'manager_2fa') {
        const result = await api('/auth/manager/2fa/verify', { method: 'POST', body: JSON.stringify({ challengeToken, code }) });
        setAccessToken(result.accessToken);
        auth.setUser(result.user);
        navigate('/manager/dashboard', { replace: true });
      } else if (!isManager && purpose === 'login' && judgeDemoMode && step === 'details') {
        const result = await api('/auth/judge/demo-login', { method: 'POST', body: JSON.stringify({ email, password }) });
        setAccessToken(result.accessToken);
        auth.setUser(result.user);
        navigate('/dashboard', { replace: true });
      } else if (step === 'details') {
        const result = await api('/auth/otp/request', { method: 'POST', body: JSON.stringify({ phone, purpose }) });
        setStep('verify');
        setNotice(result.developmentCode ? `Demo code: ${result.developmentCode}. It expires in 5 minutes.` : 'A verification code has been sent to your phone.');
      } else {
        const result = await api('/auth/otp/verify', {
          method: 'POST',
          body: JSON.stringify({
            phone,
            code,
            purpose,
            ...(purpose === 'signup' ? { displayName: name, ...(email.trim() ? { email: email.trim() } : {}) } : {})
          })
        });
        setAccessToken(result.accessToken);
        auth.setUser(result.user);
        navigate('/dashboard', { replace: true });
      }
    } catch (e) {
      if (step === 'verify' || step === 'manager_2fa') setCode('');
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const title = isManager ? 'Manager Login' : purpose === 'signup' ? 'Create your account' : 'Welcome back';
  const subtitle = isManager
    ? judgeManagerDemoMode
      ? 'Sign in to the read-only judge manager preview.'
      : 'Sign in to manage bicycles, stations, and city demand.'
    : purpose === 'signup'
      ? 'Create one account to rent bicycles and share your own.'
      : judgeDemoMode
        ? 'Sign in with the judge demo credentials.'
        : 'Log in with the phone number on your VeloCity account.';
  const passwordField = (label, minLength = 8) => (
    <label>{label}
      <span className="password-input-wrap">
        <input
          type={passwordVisible ? 'text' : 'password'}
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={minLength}
          maxLength={200}
          autoCapitalize="none"
          spellCheck="false"
        />
        <button
          type="button"
          className="password-visibility-toggle"
          aria-label={passwordVisible ? 'Hide password' : 'Show password'}
          aria-pressed={passwordVisible}
          onClick={() => setPasswordVisible((visible) => !visible)}
        >
          {passwordVisible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </span>
    </label>
  );

  return (
    <main className="auth-layout">
      <section className="auth-story">
        <Brand />
        <div className="story-copy">
          <span className="eyebrow">MOVE WITH YOUR CITY</span>
          <h1>Better rides.<br />Brighter streets.</h1>
          <p>Find a bicycle nearby, share one you own, and make everyday journeys a little greener.</p>
          <div className="story-points">
            <span><MapPin size={16} /> Bikes close to home</span>
            <span><Leaf size={16} /> Greener daily travel</span>
          </div>
        </div>
        <div className="story-footer">SMART BICYCLES. SMARTER NEIGHBOURHOODS. GREENER CITIES.</div>
      </section>

      <section className="auth-panel">
        <div className="auth-top">
          <Link to="/" className="back-home">← Back to home</Link>
          <Link to={isManager ? '/login' : '/manager/login'}>{isManager ? 'User login' : 'Manager Login'} <ArrowRight size={14} /></Link>
        </div>

        <form className="auth-form" onSubmit={submit}>
          <div className="form-icon">{isManager ? <ShieldCheck /> : <Bike />}</div>
          {(kind === 'login' || kind === 'signup' || isManager) && (
            <nav className="auth-mode-switch" aria-label="Authentication mode">
              <Link className={!isManager && purpose === 'login' ? 'active' : ''} to="/login">User login</Link>
              <Link className={!isManager && purpose === 'signup' ? 'active' : ''} to="/signup">User sign up</Link>
              <Link className={isManager ? 'active' : ''} to="/manager/login">Manager login</Link>
            </nav>
          )}
          <h2>{step === 'verify' || step === 'manager_2fa' ? 'Verify code' : judgeManagerDemoMode ? 'Judge manager demo login' : judgeDemoMode ? 'Judge demo login' : title}</h2>
          <p>
            {step === 'verify'
              ? `Enter the 6-digit code sent to ${phone}.`
              : step === 'manager_2fa'
                ? 'Enter the 6-digit two-factor code for your manager account.'
                : subtitle}
          </p>

          {auth.serviceIssue && (
            <div className="service-warning" role="status">{auth.serviceIssue} Start PostgreSQL and Redis, then retry.</div>
          )}

          {isManager && judgeManagerDemoMode && step === 'details' ? (
            <>
              <label>Judge manager email<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="judge-manager@example.com" required maxLength={254} autoCapitalize="none" spellCheck="false" /></label>
              {passwordField('Password', 20)}
            </>
          ) : isManager ? (
            step === 'manager_2fa' ? (
              <label>6-digit 2FA code
                <input autoFocus inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" required minLength={6} maxLength={6} pattern="[0-9]{6}" />
              </label>
            ) : (
              <>
                <label>Manager email<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@velocity.city" required maxLength={254} autoCapitalize="none" spellCheck="false" /></label>
                {passwordField('Password')}
              </>
            )
          ) : step === 'details' && judgeDemoMode ? (
            <>
              <label>Judge email<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="judge@example.com" required maxLength={254} autoCapitalize="none" spellCheck="false" /></label>
              {passwordField('Password', 20)}
            </>
          ) : step === 'details' ? (
            <>
              {purpose === 'signup' && (
                <>
                  <label>Full name<input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex Morgan" required minLength={2} maxLength={100} pattern="[A-Za-z][A-Za-z .'-]{1,99}" title="Enter at least 2 characters using letters, spaces, apostrophes, periods, or hyphens." /></label>
                  <label>Email<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="alex@example.com" required maxLength={254} autoCapitalize="none" spellCheck="false" /></label>
                </>
              )}
              <label>Phone number<input type="tel" inputMode="tel" autoFocus autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 555 555 0100" required pattern="[+]?[1-9][0-9 ()-]{7,18}" title="Enter a valid international phone number, including country code." /></label>
            </>
          ) : (
            <label>6-digit code<input autoFocus inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000" required minLength={6} maxLength={6} pattern="[0-9]{6}" /></label>
          )}

          {purpose === 'login' && step === 'details' && (
            <aside className="auth-credentials" aria-label="Sign-in details">
              <strong>Sign-in details</strong>
              <p>
                {isManager
                  ? judgeManagerDemoMode
                    ? 'Use the read-only demo email and password shared with you.'
                    : 'Use the email and password provided by your administrator. If enabled, you will also be asked for a 2FA code.'
                  : judgeDemoMode
                    ? 'Use the demo email and password shared with you.'
                    : 'Enter the phone number registered to your account. We will send you a one-time code; in development, the code appears here after you request it.'}
              </p>
            </aside>
          )}

          {notice && <div className="notice" role="status">{notice}</div>}
          {error && <div className="error" role="alert">{error}</div>}

          <button className="primary-button" disabled={busy}>
            {busy ? (
              <><LoaderCircle className="spin" size={17} /> Please wait…</>
            ) : (
              <>{isManager ? (step === 'manager_2fa' ? 'Verify 2FA' : judgeManagerDemoMode ? 'Sign in to read-only demo' : 'Sign in to dashboard') : step === 'verify' ? 'Verify and continue' : judgeDemoMode ? 'Sign in to demo dashboard' : purpose === 'signup' ? 'Create account' : 'Send login code'} <ArrowRight size={17} /></>
            )}
          </button>

          {!isManager && step === 'verify' && (
            <button type="button" className="link-button" disabled={busy} onClick={() => { setStep('details'); setCode(''); setNotice(''); setError(''); }}>
              Change phone number
            </button>
          )}

          <div className="secure-note"><ShieldCheck size={15} /> Your details are protected</div>
          {!isManager && step === 'details' && (
            <div className="auth-switch">
              {purpose === 'signup' ? <>Already have an account? <Link to="/login">Log in</Link></> : <>New to VeloCity? <Link to="/signup">Create an account</Link></>}
              {purpose === 'login' && judgeDemoLoginEnabled && (
                <button type="button" className="link-button" disabled={busy} onClick={() => { setJudgeDemoMode(!judgeDemoMode); setError(''); setNotice(''); setEmail(''); setPassword(''); setPasswordVisible(false); }}>
                  {judgeDemoMode ? 'Use phone verification' : 'Judge demo login'}
                </button>
              )}
            </div>
          )}
          {isManager && (
            <div className="auth-switch manager-note">
              Manager accounts are provisioned by an administrator. There is no public manager sign-up.
              {step === 'details' && judgeManagerDemoLoginEnabled && (
                <button type="button" className="link-button" disabled={busy} onClick={() => { setJudgeManagerDemoMode(!judgeManagerDemoMode); setError(''); setNotice(''); setEmail(''); setPassword(''); setPasswordVisible(false); }}>
                  {judgeManagerDemoMode ? 'Use manager credentials' : 'Judge manager demo login'}
                </button>
              )}
            </div>
          )}
        </form>
        <div className="auth-bottom">By continuing, you agree to our Terms of Service and Privacy Policy.</div>
      </section>
    </main>
  );
}

function PageLoading() {
  return <main className="page-loading"><LoaderCircle className="spin" /><span>Restoring your secure session…</span></main>;
}

function ProtectedSectionRoute({ role }) {
  const { section } = useParams();
  return <ProtectedRoute role={role} initialSection={section || 'overview'} />;
}

function ProtectedRoute({ role, initialSection }) {
  const { user, setUser, loading } = useAuth();
  if (loading) return <PageLoading />;
  if (!user) return <Navigate to={role === 'manager' ? '/manager/login' : '/login'} replace />;
  if (user.role !== role) return <Navigate to={user.role === 'manager' ? '/manager/dashboard' : '/dashboard'} replace />;
  if (role === 'manager' && user.is_demo) return <JudgeManagerDashboard user={user} onUserUpdate={setUser} />;
  return role === 'manager'
    ? <ManagerDashboard user={user} onUserUpdate={setUser} initialSection={initialSection || 'overview'} />
    : <UserDashboard user={user} onUserUpdate={setUser} initialSection={initialSection || 'overview'} />;
}

function ProtectedUserStationsRoute() {
  const { user, loading } = useAuth();
  if (loading) return <PageLoading />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'user') return <Navigate to="/manager/dashboard" replace />;
  return <UserStationsPage />;
}

function ProtectedManagerSubPage({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <PageLoading />;
  if (!user) return <Navigate to="/manager/login" replace />;
  if (user.role !== 'manager') return <Navigate to="/dashboard" replace />;
  if (user.is_demo) return <Navigate to="/manager/dashboard" replace />;
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<AuthPage kind="login" />} />
        <Route path="/signup" element={<AuthPage kind="signup" />} />
        <Route path="/manager/login" element={<AuthPage kind="manager" />} />
        <Route path="/dashboard" element={<ProtectedRoute role="user" />} />
        <Route path="/dashboard/:section" element={<ProtectedSectionRoute role="user" />} />
        <Route path="/stations" element={<ProtectedUserStationsRoute />} />
        <Route path="/manager/dashboard" element={<ProtectedRoute role="manager" initialSection="overview" />} />
        <Route path="/manager/dashboard/:section" element={<ProtectedSectionRoute role="manager" />} />
        <Route path="/manager/stations" element={<ProtectedManagerSubPage><ManagerStationsPage /></ProtectedManagerSubPage>} />
        <Route path="/manager/bicycles" element={<ProtectedManagerSubPage><ManagerBicyclesPage /></ProtectedManagerSubPage>} />
        <Route path="/manager/listings" element={<ProtectedManagerSubPage><ManagerListingsPage /></ProtectedManagerSubPage>} />
        <Route path="/manager/analytics/demand" element={<ProtectedRoute role="manager" initialSection="demand" />} />
        <Route path="/manager/sustainability" element={<ProtectedRoute role="manager" initialSection="sustainability" />} />
        <Route path="/manager/redistribution" element={<ProtectedRoute role="manager" initialSection="redistribution" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
