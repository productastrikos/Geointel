import type { HazardHeaderTile } from '@simulation';

const STATUS_CLASS: Record<HazardHeaderTile['status'], string> = {
  green: 'core-tile-green', amber: 'core-tile-amber', red: 'core-tile-red', neutral: 'core-tile-neutral',
};

/**
 * The hazard header tile (KPI rebuild Stage 2) — a wide band above the Core 5 showing this hazard's
 * own distinct readings (e.g. flood's river gauges, cyclone's storm parameters), computed live.
 */
export function HazardHeaderCard({ header }: { header: HazardHeaderTile }) {
  return (
    <div className={`hazard-header-card ${STATUS_CLASS[header.status]}`}>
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
