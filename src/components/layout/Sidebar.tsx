import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, Radar, Boxes, Shield, Route as RouteIcon, ClipboardCheck, BookMarked } from 'lucide-react';

const EXPANDED_KEY = 'astrikos-nav-expanded';

function loadExpanded(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(EXPANDED_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}

function saveExpanded(state: Record<string, boolean>) {
  try { localStorage.setItem(EXPANDED_KEY, JSON.stringify(state)); } catch { /* ignore */ }
}

interface AarChild { to: string; label: string }
const AAR_CHILDREN: AarChild[] = [
  { to: '/after-action/report', label: 'Report' },
  { to: '/after-action/analytics', label: 'Analytics' },
  { to: '/after-action/lessons-training', label: 'Lessons & training' },
];

export function Sidebar({ mobileOpen, onCloseMobile }: { mobileOpen: boolean; onCloseMobile: () => void }) {
  const location = useLocation();
  const aarActive = location.pathname.startsWith('/after-action');
  const [aarOpen, setAarOpen] = useState<boolean>(() => {
    const saved = loadExpanded();
    return saved['/after-action'] ?? aarActive;
  });

  function toggleAar() {
    setAarOpen((prev) => {
      const next = !prev;
      const saved = loadExpanded();
      saveExpanded({ ...saved, '/after-action': next });
      return next;
    });
  }

  return (
    <>
      {mobileOpen && <div className="drawer-backdrop" onClick={onCloseMobile} />}
      <aside className={`app-sidebar ${mobileOpen ? 'is-open' : ''}`}>
        <div className="nav-section-label">Command centre</div>
        <nav className="nav-list">
          <NavLink
            to="/situational-awareness"
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <Radar size={16} />
            <span className="nav-item-label">Situational Awareness</span>
          </NavLink>

          <NavLink
            to="/resources"
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <Boxes size={16} />
            <span className="nav-item-label">Resources &amp; Assets</span>
          </NavLink>

          <NavLink
            to="/ndrf"
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <Shield size={16} />
            <span className="nav-item-label">NDRF &amp; Teams</span>
          </NavLink>

          <NavLink
            to="/operations"
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <RouteIcon size={16} />
            <span className="nav-item-label">Operations &amp; Logistics</span>
          </NavLink>

          {/* After-Action Review is the only item with a dropdown */}
          <div className="nav-group">
            <button
              type="button"
              className={`nav-item nav-group-toggle ${aarActive ? 'active' : ''}`}
              onClick={toggleAar}
              aria-expanded={aarOpen}
            >
              <ClipboardCheck size={16} />
              <span className="nav-item-label">After-Action Review</span>
              <ChevronDown size={14} className={`nav-group-chevron ${aarOpen ? 'is-open' : ''}`} />
            </button>
            {aarOpen && (
              <div className="nav-sublist">
                {AAR_CHILDREN.map((c) => (
                  <NavLink
                    key={c.to}
                    to={c.to}
                    className={({ isActive }) => `nav-subitem ${isActive ? 'active' : ''}`}
                    onClick={onCloseMobile}
                  >
                    {c.label}
                  </NavLink>
                ))}
              </div>
            )}
          </div>
        </nav>

        <div className="nav-section-label">Reference</div>
        <nav className="nav-list">
          <NavLink
            to="/sources"
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <BookMarked size={16} />
            <span className="nav-item-label">Sources</span>
          </NavLink>
        </nav>

        <div className="powered-by">
          <strong>ASTRIKOS</strong>
          <span>GEOINTEL</span>
        </div>
      </aside>
    </>
  );
}
