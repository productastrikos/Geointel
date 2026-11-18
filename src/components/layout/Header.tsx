import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Menu, Sparkles, Bell, Sun, Moon, UserRound, Presentation, LogOut } from 'lucide-react';
import { useStore } from '../../store/uiStore';
import { useScenario } from '../../api/queries';
import { useSimAlerts } from '../../store/simulationStore';
import { useAuthStore } from '../../auth/authStore';
import { READ_ONLY_ROLES } from '../../auth/access';
import { isUrgentUnacknowledged } from '../../lib/alerts';
import { AdvisoryPopover } from '../advisory/AdvisoryPopover';
import { SimulationControls } from './SimulationControls';

const ROLE_LABEL: Record<string, string> = {
  admin: 'Admin', commander: 'Commander', agency_officer: 'Agency Officer', analyst: 'Analyst', viewer: 'Viewer / Presentation',
};

const SCENARIO_NAME: Record<string, string> = {
  flood: 'Siang Basin',
  cyclone: 'Saurashtra & Kutch coast',
  landslide: 'Tawang / West Kameng / NH 13',
  seismic: 'Itanagar-Naharlagun',
};

export function Header({ onToggleMobile }: { onToggleMobile: () => void }) {
  const theme = useStore((s) => s.theme);
  const toggleTheme = useStore((s) => s.toggleTheme);
  const advisoryOpen = useStore((s) => s.advisoryOpen);
  const toggleAdvisory = useStore((s) => s.toggleAdvisory);
  const presentationMode = useStore((s) => s.presentationMode);
  const setPresentationMode = useStore((s) => s.setPresentationMode);
  const scenario = useScenario();
  const hazardMode = useStore((s) => s.hazardMode);
  const liveAlerts = useSimAlerts(hazardMode);
  const openAlertsOverview = useStore((s) => s.openAlertsOverview);
  const [profileOpen, setProfileOpen] = useState(false);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();
  // Bell count = unacknowledged Critical + High only — Medium/Info, and anything already
  // acknowledged/assigned/resolved, never inflate this number.
  const openAlertsCount = liveAlerts.filter(isUrgentUnacknowledged).length;

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  const criticalCount = scenario.alerts.filter((a) => a.severity === 'danger').length + scenario.gaps.filter((g) => g.severity === 'critical').length;

  return (
    <header className="app-header">
      <button className="icon-btn only-mobile" aria-label="Open menu" onClick={onToggleMobile} type="button">
        <Menu size={16} />
      </button>

      <a className="brand-link astk-lockup" href="/">
        <div className="astk-lockup-text">
          <span className="astk-lockup-name">ASTRIKOS</span>
          <span className="astk-lockup-product">GEOINTEL</span>
          <span className="astk-lockup-descriptor hide-mobile">Multi-Hazard Intelligence &amp; Disaster Response</span>
        </div>
      </a>

      <span className="exercise-tag" title="Scenario region for this exercise.">Scenario: {SCENARIO_NAME[hazardMode] ?? scenario.region}</span>

      <span className="geo-crumb hide-mobile">India › <strong>{scenario.region}</strong></span>

      <span className="header-spacer" />

      <button
        className={`icon-btn hide-mobile ${presentationMode ? 'active' : ''}`}
        aria-label="Presentation mode"
        title="Presentation mode"
        onClick={() => setPresentationMode(!presentationMode)}
        type="button"
      >
        <Presentation size={16} />
      </button>

      <div style={{ position: 'relative' }}>
        <button
          className={`app-advisory-btn ${advisoryOpen ? 'is-on' : ''}`}
          aria-expanded={advisoryOpen}
          onClick={toggleAdvisory}
          type="button"
        >
          <Sparkles size={15} />
          <span>Advisory</span>
          {criticalCount > 0 && <span className="ai-top-count">{criticalCount}</span>}
        </button>
        {advisoryOpen && <AdvisoryPopover onClose={toggleAdvisory} />}
      </div>

      <SimulationControls />

      <button
        className={`icon-btn ${openAlertsCount > 0 ? 'is-urgent' : ''}`} aria-label={`Alerts: ${openAlertsCount} open`}
        title={`${openAlertsCount} open alert${openAlertsCount === 1 ? '' : 's'}`} onClick={openAlertsOverview} type="button"
      >
        <Bell size={16} />
        {openAlertsCount > 0 && <span className="notif-dot">{openAlertsCount}</span>}
      </button>

      <button className="icon-btn" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} onClick={toggleTheme} type="button">
        {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
      </button>

      {user && (
        <span
          className="status-chip status-chip-neutral hide-mobile" data-testid="role-chip"
          title={`${user.name} · ${ROLE_LABEL[user.role]}${user.agencyName ? ` · ${user.agencyName}` : ''}`}
          style={{ whiteSpace: 'nowrap' }}
        >
          {user.role === 'agency_officer'
            ? `Officer${user.agencyName ? ` · ${/air force/i.test(user.agencyName) ? 'IAF' : user.agencyName}` : ''}`
            : user.role === 'viewer' ? 'Viewer' : ROLE_LABEL[user.role]}
          {READ_ONLY_ROLES.includes(user.role) ? ' · Read-only' : ''}
        </span>
      )}

      <div style={{ position: 'relative' }}>
        <button className="icon-btn" aria-label="Account" title={user ? `${user.name} · ${ROLE_LABEL[user.role]}` : 'Account'} aria-expanded={profileOpen} onClick={() => setProfileOpen((v) => !v)} type="button">
          <UserRound size={16} />
        </button>
        {profileOpen && (
          <div className="profile-menu">
            <div className="profile-menu-header">
              <div>
                <div className="name">{user?.name ?? 'Unknown'}</div>
                <div className="notif-sub">{user ? ROLE_LABEL[user.role] : ''}{user?.agencyName ? ` · ${user.agencyName}` : ''}</div>
              </div>
            </div>
            <div className="profile-menu-section">
              <button className="profile-menu-item" type="button" onClick={handleLogout}>
                <LogOut size={14} /> Sign out
              </button>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
