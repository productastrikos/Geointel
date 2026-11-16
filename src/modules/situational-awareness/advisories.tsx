import { Sparkles, Clock } from 'lucide-react';
import { Panel, EmptyState } from '../../components/ui/Primitives';
import { useAllAdvisories } from '../../api/queries';
import { useStore } from '../../store/uiStore';

const SEV_TONE: Record<string, 'danger' | 'warning' | 'info'> = { critical: 'danger', high: 'warning', medium: 'info', low: 'info' };
const SEV_RANK: Record<string, number> = { critical: 3, high: 2, medium: 1, low: 0 };

/**
 * The full advisory list (brief Phase 8a: "top 3 in the Advisory panel, the rest in Situational
 * Awareness > Advisories") — every module's page already shows its own top 3 via `AdvisoryStrip`;
 * this is the one place that shows all of them at once for this hazard, ranked by severity. Every
 * entry is one of this build's real rule-based advisories (never AI — see the fixed "Rule-based
 * advisory" label on each), generated from a real KPI currently off its threshold, never invented.
 */
export default function AdvisoriesList() {
  const hazardMode = useStore((s) => s.hazardMode);
  const { data } = useAllAdvisories(hazardMode);
  const sorted = [...(data ?? [])].sort((a, b) => (SEV_RANK[b.severity] ?? 0) - (SEV_RANK[a.severity] ?? 0));

  if (!data) return null;
  if (sorted.length === 0) {
    return <EmptyState icon={<Sparkles size={22} />} title="No advisories right now" text="Every tracked KPI is currently on track for this hazard." />;
  }

  return (
    <Panel title="All advisories" eyebrow={`${sorted.length} rule-based advisories, most severe first — label is always "Advisory", never AI`} flush>
      <ul className="list-plain">
        {sorted.map((a) => (
          <li key={a.id} className="panel-pad" style={{ borderBottom: '1px solid var(--app-border-soft)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span className={`status-chip status-chip-${SEV_TONE[a.severity] ?? 'info'}`}>{a.severity}</span>
              <span style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '.06em', color: 'var(--app-text-faint)' }}>
                <Sparkles size={10} style={{ verticalAlign: -1, marginRight: 3 }} /> {a.label}
              </span>
            </div>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>{a.whatIsHappening}</div>
            <div style={{ fontSize: 11.5, color: 'var(--app-text-faint)', marginBottom: 8 }}>{a.whyItMatters}</div>
            <ul className="list-plain" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {a.actions.map((act, i) => (
                <li key={i} style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Clock size={11} style={{ color: 'var(--app-text-faint)', flexShrink: 0 }} />
                  <span>{act.text}</span>
                  <span style={{ color: 'var(--app-text-faint)' }}>· {act.ownerAgency} · within {act.etaHours}h</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
