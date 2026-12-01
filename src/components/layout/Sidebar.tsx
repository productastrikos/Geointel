import { useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, Radar, Boxes, Shield, Route as RouteIcon, ClipboardCheck, BookMarked } from 'lucide-react';
import { useAuthStore } from '../../auth/authStore';
import { canAccessNav, type NavKey } from '../../auth/access';
import { usePendingAssetApprovals } from '../../modules/resources-assets/useAssetApprovals';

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

interface AarChild { to: string; label: string; key: NavKey }
const AAR_CHILDREN: AarChild[] = [
  { to: '/after-action/report', label: 'Report', key: 'aar-report' },
  { to: '/after-action/analytics', label: 'Analytics', key: 'aar-analytics' },
  { to: '/after-action/lessons-training', label: 'Lessons & training', key: 'aar-lessons' },
];

interface NavEntry { to: string; label: ReactNode; icon: ReactNode; key: NavKey }
const MAIN_NAV: NavEntry[] = [
  { to: '/situational-awareness', label: 'Situational Awareness', icon: <Radar size={16} />, key: 'sa' },
  { to: '/resources', label: <>Resources &amp; Assets</>, icon: <Boxes size={16} />, key: 'resources' },
  { to: '/ndrf', label: <>NDRF &amp; Teams</>, icon: <Shield size={16} />, key: 'ndrf' },
  { to: '/operations', label: <>Operations &amp; Logistics</>, icon: <RouteIcon size={16} />, key: 'operations' },
];

export function Sidebar({ mobileOpen, onCloseMobile }: { mobileOpen: boolean; onCloseMobile: () => void }) {
  const location = useLocation();
  const role = useAuthStore((s) => s.user?.role);
  const aarActive = location.pathname.startsWith('/after-action');
  const pendingAssets = usePendingAssetApprovals().length; // 0 unless the user can approve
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

  const mainItems = MAIN_NAV.filter((n) => canAccessNav(role, n.key));
  const aarItems = AAR_CHILDREN.filter((c) => canAccessNav(role, c.key));
  const showSources = canAccessNav(role, 'sources');
  const showCommand = mainItems.length > 0 || aarItems.length > 0;

  return (
    <>
      {mobileOpen && <div className="drawer-backdrop" onClick={onCloseMobile} />}
      <aside className={`app-sidebar ${mobileOpen ? 'is-open' : ''}`}>
        {showCommand && <div className="nav-section-label">Command centre</div>}
        {showCommand && (
          <nav className="nav-list">
            {mainItems.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''} ${n.key === 'resources' && pendingAssets > 0 ? 'nav-item-attn' : ''}`}
                onClick={onCloseMobile}
                title={n.key === 'resources' && pendingAssets > 0 ? `${pendingAssets} asset request${pendingAssets === 1 ? '' : 's'} waiting for your approval` : undefined}
              >
                {n.icon}
                <span className="nav-item-label">{n.label}</span>
                {n.key === 'resources' && pendingAssets > 0 && <span className="nav-attn-badge" aria-label={`${pendingAssets} requests awaiting approval`}>{pendingAssets}</span>}
              </NavLink>
            ))}

            {/* After-Action Review is the only item with a dropdown */}
            {aarItems.length > 0 && (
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
                    {aarItems.map((c) => (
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
            )}
          </nav>
        )}

        {showSources && (
          <>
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
          </>
        )}

        <div className="powered-by">
          <strong>ASTRIKOS</strong>
          <span>GEOINTEL</span>
        </div>
      </aside>
    </>
  );
}
