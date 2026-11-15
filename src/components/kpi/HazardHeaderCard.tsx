import type { HazardHeaderTile } from '@simulation';
import { useStore } from '../../store/uiStore';

const STATUS_CLASS: Record<HazardHeaderTile['status'], string> = {
  green: 'core-tile-green', amber: 'core-tile-amber', red: 'core-tile-red', neutral: 'core-tile-neutral',
};

/**
 * The hazard header tile (KPI rebuild Stage 2) — a wide band above the Core 5 showing this hazard's
 * own distinct readings (e.g. flood's river gauges, cyclone's storm parameters), computed live.
 * Clickable only when `drillDownKind` is set (currently flood's river-gauge breakdown, brief §9) —
 * other hazards' headers have no dedicated drilldown yet, so they stay a plain, non-interactive band
 * rather than a dead click.
 */
export function HazardHeaderCard({ header }: { header: HazardHeaderTile }) {
  const openTile = useStore((s) => s.openTile);
  const clickable = !!header.drillDownKind;
  const open = () => { if (header.drillDownKind) openTile({ kind: header.drillDownKind, label: header.label }); };
  return (
    <div
      className={`hazard-header-card ${STATUS_CLASS[header.status]} ${clickable ? 'is-clickable' : ''}`}
      role={clickable ? 'button' : undefined} tabIndex={clickable ? 0 : undefined}
      onClick={clickable ? open : undefined}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') open(); } : undefined}
    >
      <div className="hazard-header-top">
        <span className="hazard-header-label">{header.label}</span>
        <span className="hazard-header-reason">{header.reason}</span>
      </div>
      <div className="hazard-header-fields">
        {header.fields.map((f) => (
          <div key={f.label} className="hazard-header-field">
            <div className="hazard-header-field-label">{f.label}</div>
            <div className="hazard-header-field-value">{f.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
