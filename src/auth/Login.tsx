import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Lock, User, ShieldCheck, Radar, Gauge, Sparkles, LineChart } from 'lucide-react';
import { useAuthStore } from './authStore';
import { canAccessPath, landingPathFor } from './access';
import '../styles/login.css';

const DEMO_PASSWORD = 'Demo1234!';
const DEMO_ACCOUNTS = [
  { email: 'admin', label: 'Admin', password: 'Astrikos2026' },
  { email: 'commander@geointel.demo', label: 'Commander', password: DEMO_PASSWORD },
  { email: 'officer.ndrf@geointel.demo', label: 'Agency Officer (NDRF)', password: DEMO_PASSWORD },
  { email: 'officer.iaf@geointel.demo', label: 'Agency Officer (IAF)', password: DEMO_PASSWORD },
  { email: 'analyst@geointel.demo', label: 'Analyst', password: DEMO_PASSWORD },
  { email: 'viewer@geointel.demo', label: 'Viewer / Presentation', password: DEMO_PASSWORD },
];

const HAZARDS = ['Flood', 'Cyclone', 'Landslide', 'Seismic'];
const CAPABILITIES = [
  { icon: Radar, title: 'Live situational awareness', body: 'Map, sensors, CCTV, incidents and emergency calls for the active hazard in one view.' },
  { icon: Gauge, title: 'KPIs and alerts that agree', body: 'Calibrated targets, threshold alerts and drill-downs driven by the same live engine.' },
  { icon: Sparkles, title: 'AI-assisted response plans', body: 'Ranked routes and modes — authorised by a Commander, accepted by the agency, tracked by all.' },
  { icon: LineChart, title: 'After-action analytics', body: 'Response times, rescues, evacuation and supplies — reviewed with full audit history.' },
];

const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:4000';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [apiUp, setApiUp] = useState<boolean | null>(null);
  const login = useAuthStore((s) => s.login);
  const status = useAuthStore((s) => s.status);
  const error = useAuthStore((s) => s.error);
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

  // A real reachability check — the status panel reports what the API actually says.
  useEffect(() => {
    const ctl = new AbortController();
    fetch(`${API_URL}/health`, { signal: ctl.signal })
      .then((r) => setApiUp(r.ok))
      .catch(() => { if (!ctl.signal.aborted) setApiUp(false); });
    return () => ctl.abort();
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      await login(email, password);
      // Back to the deep link they were bounced from if their role may open it, else their role's landing page.
      const user = useAuthStore.getState().user;
      navigate(from && canAccessPath(user?.role, from) && from !== '/' ? from : landingPathFor(user), { replace: true });
    } catch {
      /* error is surfaced via authStore.error */
    }
  }

  function quickFill(account: { email: string; password: string }) {
    setEmail(account.email);
    setPassword(account.password);
  }

  const base = import.meta.env.BASE_URL;

  return (
    <div className="lgn" style={{ backgroundImage: `url(${base}login-bg.webp)` }}>
      <div className="lgn-shade" aria-hidden="true" />

      <div className="lgn-grid">
        {/* ── Left: brand + what GEOINTEL is ───────────────────────────────────────────── */}
        <section className="lgn-brand">
          <img className="lgn-logo" src={`${base}astrikos-logo.png`} alt="Astrikos" />

          <div className="lgn-hero">
            <div className="lgn-eyebrow">Astrikos GEOINTEL</div>
            <h1>Multi-hazard intelligence &amp; disaster response.</h1>
            <p className="lgn-lead">
              One command centre that turns live hazard data into decisions — from the first warning to the
              after-action review — for the agencies that respond.
            </p>

            <ul className="lgn-caps">
              {CAPABILITIES.map(({ icon: Icon, title, body }) => (
                <li key={title}>
                  <span className="lgn-cap-icon"><Icon size={16} /></span>
                  <span><strong>{title}</strong><em>{body}</em></span>
                </li>
              ))}
            </ul>

            <div className="lgn-hazards" aria-label="Hazards covered">
              {HAZARDS.map((h, i) => (
                <span key={h}>{i > 0 && <i aria-hidden="true">·</i>}{h}</span>
              ))}
            </div>
          </div>

          <div className="lgn-foot"><span className="lgn-dot" /> Situational awareness · Resources · NDRF &amp; teams · Operations · After-action</div>
        </section>

        {/* ── Right: sign in ───────────────────────────────────────────────────────────── */}
        <section className="lgn-panel">
          <div className="lgn-secure"><span className="lgn-dot" /> Secure access</div>
          <h2>GEOINTEL Command Centre</h2>
          <p className="lgn-sub">Sign in to access the multi-hazard command centre. Access is role-based.</p>

          {error && <div className="lgn-error" role="alert"><strong>Sign-in failed</strong> {error}</div>}

          <form onSubmit={handleSubmit} className="lgn-form">
            <label>
              <span>Email / Username</span>
              <div className="lgn-field">
                <User size={14} />
                <input type="text" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin" autoFocus autoComplete="username" />
              </div>
            </label>
            <label>
              <span className="lgn-label-row">Password
                <button type="button" className="lgn-link" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Hide password' : 'Show password'}>
                  {showPw ? <><EyeOff size={11} /> Hide</> : <><Eye size={11} /> Show</>}
                </button>
              </span>
              <div className="lgn-field">
                <Lock size={14} />
                <input type={showPw ? 'text' : 'password'} required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" />
              </div>
            </label>
            <button className="lgn-submit" type="submit" disabled={status === 'authenticating'}>
              {status === 'authenticating' ? <span className="app-spinner" /> : <>Sign in <ArrowRight size={14} /></>}
            </button>
          </form>

          <div className="lgn-demo">
            <div className="lgn-demo-head"><ShieldCheck size={13} /> Demo logins only — click a role to autofill</div>
            <div className="lgn-chips">
              {DEMO_ACCOUNTS.map((d) => (
                <button key={d.email} type="button" className="lgn-chip" onClick={() => quickFill(d)}>{d.label}</button>
              ))}
            </div>
          </div>

          <div className="lgn-status">
            <div className="lgn-status-head">
              <span>Platform status</span>
              <b className={apiUp === false ? 'is-down' : apiUp ? 'is-up' : ''}>{apiUp === null ? 'Checking…' : apiUp ? 'Operational' : 'Unavailable'}</b>
            </div>
            <div className="lgn-status-row"><span>Authentication services</span><em>{apiUp === null ? '—' : apiUp ? 'Operational' : 'Unreachable'}</em></div>
            <div className="lgn-status-row"><span>Simulation engine</span><em>{apiUp === null ? '—' : apiUp ? 'Live' : 'Offline'}</em></div>
          </div>

          <p className="lgn-env">ENV: DEMO — representative demonstration data only.</p>
        </section>
      </div>
    </div>
  );
}
