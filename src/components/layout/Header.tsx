import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Menu, Sparkles, Bell, Sun, Moon, UserRound, Presentation, LogOut } from 'lucide-react';
import { useStore } from '../../store/uiStore';
import { useScenario } from '../../api/queries';
import { useAuthStore } from '../../auth/authStore';
import { AdvisoryPopover } from '../advisory/AdvisoryPopover';
import { SimulationControls } from './SimulationControls';

const ROLE_LABEL: Record<string, string> = {
  admin: 'Admin', commander: 'Commander', agency_officer: 'Agency Officer', analyst: 'Analyst', viewer: 'Viewer / Presentation',
};

export function Header({ onToggleMobile }: { onToggleMobile: () => void }) {
  const theme = useStore((s) => s.theme);
  const toggleTheme = useStore((s) => s.toggleTheme);
  const advisoryOpen = useStore((s) => s.advisoryOpen);
  const toggleAdvisory = useStore((s) => s.toggleAdvisory);
  const presentationMode = useStore((s) => s.presentationMode);
  const setPresentationMode = useStore((s) => s.setPresentationMode);
  const scenario = useScenario();
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const navigate = useNavigate();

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
          <span>AI Advisory</span>
          {criticalCount > 0 && <span className="ai-top-count">{criticalCount}</span>}
        </button>
        {advisoryOpen && <AdvisoryPopover onClose={toggleAdvisory} />}
      </div>

      <SimulationControls />

      <div style={{ position: 'relative' }}>
        <button className="icon-btn" aria-label="Notifications" onClick={() => setNotifOpen((v) => !v)} type="button">
          <Bell size={16} />
          <span className="notif-dot">{scenario.incidents.length}</span>
        </button>
        {notifOpen && (
          <div className="profile-menu notif-menu">
            <div className="profile-menu-header">
              <div>
                <div className="name">Field reports</div>
                <div className="notif-sub">{scenario.incidents.length} new</div>
              </div>
            </div>
            <div className="notif-feed profile-menu-section">
              {scenario.incidents.map((i) => (
                <div key={i.id} className="profile-menu-item is-unread" style={{ alignItems: 'flex-start' }}>
                  <span className="feed-dot" data-kind="workorder" />
                  <div>
                    <div className="feed-text">{i.location}: {i.text}</div>
                    <div className="feed-time">{new Date(i.time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <button className="icon-btn" aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`} onClick={toggleTheme} type="button">
        {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
      </button>

      <div style={{ position: 'relative' }}>
        <button className="icon-btn" aria-label="Account" aria-expanded={profileOpen} onClick={() => setProfileOpen((v) => !v)} type="button">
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
