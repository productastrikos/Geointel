import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, Radar, Boxes, ShieldCheck, Route as RouteIcon, ClipboardCheck, BookMarked } from 'lucide-react';

interface L2Item { to: string; label: string }
interface L1Item { to: string; label: string; icon: typeof Radar; children: L2Item[] }

// Five L1 modules, each with its L2 sub-sections (brief/design system — structure is fixed).
// Existing single-page modules map their current content onto the first L2 item ("nearest L2");
// see CHECKPOINTS.md Phase 2 entry for which L2 routes have distinct content today vs. show the
// full module page pending a deeper per-section split (a later, content-level pass, not nav/routing).
const NAV: L1Item[] = [
  {
    to: '/situational-awareness', label: 'Situational Awareness', icon: Radar,
    children: [
      { to: '/situational-awareness/overview', label: 'Overview map' },
      { to: '/situational-awareness/incidents', label: 'Incidents' },
      { to: '/situational-awareness/advisories', label: 'Advisories' },
    ],
  },
  {
    to: '/resources', label: 'Resources & Assets', icon: Boxes,
    children: [
      { to: '/resources/assets', label: 'Assets' },
      { to: '/resources/humanitarian-needs', label: 'Humanitarian needs' },
      { to: '/resources/stock-shortages', label: 'Stock & shortages' },
    ],
  },
  {
    to: '/ndrf', label: 'NDRF', icon: ShieldCheck,
    children: [
      { to: '/ndrf/teams', label: 'Teams' },
      { to: '/ndrf/deployments', label: 'Deployments' },
    ],
  },
  {
    to: '/operations', label: 'Operations & Logistics', icon: RouteIcon,
    children: [
      { to: '/operations/plans', label: 'Plans' },
      { to: '/operations/routes-deliveries', label: 'Routes & deliveries' },
      { to: '/operations/inter-agency', label: 'Inter-agency' },
    ],
  },
  {
    to: '/after-action', label: 'After-Action Review', icon: ClipboardCheck,
    children: [
      { to: '/after-action/report', label: 'Report' },
      { to: '/after-action/analytics', label: 'Analytics' },
      { to: '/after-action/lessons-training', label: 'Lessons & training' },
    ],
  },
];

const REFERENCE_NAV: L1Item[] = [
  { to: '/sources', label: 'Reference', icon: BookMarked, children: [{ to: '/sources', label: 'Sources' }] },
];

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

function NavGroup({ item, active, expanded, onToggle, onCloseMobile }: {
  item: L1Item; active: boolean; expanded: boolean; onToggle: () => void; onCloseMobile: () => void;
}) {
  return (
    <div className="nav-group">
      <button type="button" className={`nav-item nav-group-toggle ${active ? 'active' : ''}`} onClick={onToggle} aria-expanded={expanded}>
        <item.icon size={16} />
        <span className="nav-item-label">{item.label}</span>
        {item.children.length > 1 && (
          <ChevronDown size={14} className={`nav-group-chevron ${expanded ? 'is-open' : ''}`} />
        )}
      </button>
      {expanded && (
        <div className="nav-sublist">
          {item.children.map((c) => (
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
  );
}

export function Sidebar({ mobileOpen, onCloseMobile }: { mobileOpen: boolean; onCloseMobile: () => void }) {
  const location = useLocation();
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    const saved = loadExpanded();
    // Default: the L1 containing the current route starts expanded even on first visit.
    const active = NAV.find((n) => location.pathname.startsWith(n.to));
    if (active && saved[active.to] === undefined) return { ...saved, [active.to]: true };
    return saved;
  });

  function toggle(to: string) {
    setExpanded((prev) => {
      const next = { ...prev, [to]: !prev[to] };
      saveExpanded(next);
      return next;
    });
  }

  return (
    <>
      {mobileOpen && <div className="drawer-backdrop" onClick={onCloseMobile} />}
      <aside className={`app-sidebar ${mobileOpen ? 'is-open' : ''}`}>
        <div className="nav-section-label">Command centre</div>
        <nav className="nav-list">
          {NAV.map((n) => (
            <NavGroup
              key={n.to}
              item={n}
              active={location.pathname.startsWith(n.to)}
              expanded={!!expanded[n.to]}
              onToggle={() => toggle(n.to)}
              onCloseMobile={onCloseMobile}
            />
          ))}
        </nav>
        <div className="nav-section-label">Reference</div>
        <nav className="nav-list">
          {REFERENCE_NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              onClick={onCloseMobile}
            >
              <n.icon size={16} />
              {n.children[0].label}
            </NavLink>
          ))}
        </nav>
        <div className="powered-by">
          <strong>ASTRIKOS</strong>
          <span>GEOINTEL</span>
        </div>
      </aside>
    </>
  );
}
