import { useState, type FormEvent } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ShieldCheck, ArrowRight } from 'lucide-react';
import { useAuthStore } from './authStore';
import { canAccessPath, landingPathFor } from './access';
import { Callout } from '../components/ui/Primitives';

const DEMO_PASSWORD = 'Demo1234!';
const DEMO_ACCOUNTS = [
  { email: 'admin', label: 'Admin', password: 'Astrikos2026' },
  { email: 'commander@geointel.demo', label: 'Commander', password: DEMO_PASSWORD },
  { email: 'officer.ndrf@geointel.demo', label: 'Agency Officer (NDRF)', password: DEMO_PASSWORD },
  { email: 'officer.iaf@geointel.demo', label: 'Agency Officer (IAF)', password: DEMO_PASSWORD },
  { email: 'analyst@geointel.demo', label: 'Analyst', password: DEMO_PASSWORD },
  { email: 'viewer@geointel.demo', label: 'Viewer / Presentation', password: DEMO_PASSWORD },
];

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const login = useAuthStore((s) => s.login);
  const status = useAuthStore((s) => s.status);
  const error = useAuthStore((s) => s.error);
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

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

  return (
    <div style={{ position: 'relative', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--app-bg)', padding: 16, overflow: 'hidden' }}>
      {/* Background photo at 50% opacity, behind the sign-in panel */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `url(${import.meta.env.BASE_URL}login-bg.webp)`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          opacity: 0.5,
          pointerEvents: 'none',
        }}
      />
      <div className="astk-panel astk-aurora" style={{ position: 'relative', width: '100%', maxWidth: 420, padding: 32 }}>
        <div className="astk-lockup" style={{ marginBottom: 24 }}>
          <span className="astk-lockup-rule" />
          <div className="astk-lockup-text">
            <span className="astk-lockup-name">ASTRIKOS</span>
            <span className="astk-lockup-product">GEOINTEL</span>
            <span className="astk-lockup-descriptor">Multi-Hazard Intelligence &amp; Disaster Response</span>
          </div>
        </div>

        <h1 className="panel-title" style={{ marginBottom: 4 }}>Sign in</h1>
        <p style={{ fontSize: 12.5, color: 'var(--app-text-muted)', marginBottom: 20 }}>
          Role-based access to the command centre.
        </p>

        {error && <Callout tone="danger" title="Sign-in failed">{error}</Callout>}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: error ? 14 : 0 }}>
          <label className="app-field">
            <span className="app-label">Username / Email</span>
            <input className="app-input" type="text" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin" autoFocus />
          </label>
          <label className="app-field">
            <span className="app-label">Password</span>
            <input className="app-input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
          </label>
          <button className="app-primary-btn btn-md" type="submit" disabled={status === 'authenticating'} style={{ justifyContent: 'center' }}>
            {status === 'authenticating' ? <span className="app-spinner" /> : <>Sign in <ArrowRight size={14} /></>}
          </button>
        </form>

        <div style={{ marginTop: 24, paddingTop: 20, borderTop: '1px solid var(--app-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 700, color: 'var(--app-text-faint)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 10 }}>
            <ShieldCheck size={13} /> Demo logins only — click a role to autofill
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {DEMO_ACCOUNTS.map((d) => (
              <button key={d.email} type="button" className="app-control-btn btn-sm" onClick={() => quickFill(d)}>
                {d.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
