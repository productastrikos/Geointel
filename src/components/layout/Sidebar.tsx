import { NavLink } from 'react-router-dom';
import { Radar, Boxes, ShieldCheck, Route as RouteIcon, ClipboardCheck, BookMarked } from 'lucide-react';

const NAV = [
  { to: '/situational-awareness', label: 'Situational Awareness', icon: Radar },
  { to: '/resources', label: 'Resources & Assets', icon: Boxes },
  { to: '/ndrf', label: 'NDRF', icon: ShieldCheck },
  { to: '/operations', label: 'Operations & Logistics', icon: RouteIcon },
  { to: '/after-action', label: 'After-Action Review', icon: ClipboardCheck },
];

// Kept as a separate section, not a 6th command-centre module — the 5-module sidebar structure is fixed (brief/design system).
const REFERENCE_NAV = [{ to: '/sources', label: 'Sources', icon: BookMarked }];

export function Sidebar({ mobileOpen, onCloseMobile }: { mobileOpen: boolean; onCloseMobile: () => void }) {
  return (
    <>
      {mobileOpen && <div className="drawer-backdrop" onClick={onCloseMobile} />}
      <aside className={`app-sidebar ${mobileOpen ? 'is-open' : ''}`}>
        <div className="nav-section-label">Command centre</div>
        <nav className="nav-list">
          {NAV.map((n) => {
            const Icon = n.icon;
            return (
              <NavLink
                key={n.to}
                to={n.to}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                onClick={onCloseMobile}
              >
                <Icon size={16} />
                {n.label}
              </NavLink>
            );
          })}
        </nav>
        <div className="nav-section-label">Reference</div>
        <nav className="nav-list">
          {REFERENCE_NAV.map((n) => {
            const Icon = n.icon;
            return (
              <NavLink
                key={n.to}
                to={n.to}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                onClick={onCloseMobile}
              >
                <Icon size={16} />
                {n.label}
              </NavLink>
            );
          })}
        </nav>
        <div className="powered-by">
          <strong>ASTRIKOS</strong>
          <span>GEOINTEL</span>
        </div>
      </aside>
    </>
  );
}
