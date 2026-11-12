import { useState } from 'react';
import { Info } from 'lucide-react';
import { Panel, EmptyState } from '../ui/Primitives';
import type { SectorNeed, SufficiencyStatus } from '@simulation';

const SECTOR_LABEL: Record<SectorNeed['sector'], string> = {
  food: 'Food', water: 'Drinking water', shelter: 'Shelter', health: 'Health & medical',
  sanitation: 'Sanitation & hygiene', nfi: 'Non-food items', fuel: 'Fuel & power',
  communications: 'Communications', evacuation_transport: 'Evacuation transport', protection: 'Protection (vulnerable groups)',
};
const SECTOR_ORDER: SectorNeed['sector'][] = [
  'food', 'water', 'shelter', 'health', 'sanitation', 'nfi', 'fuel', 'communications', 'evacuation_transport', 'protection',
];
const STATUS_LABEL: Record<SufficiencyStatus, string> = {
  sufficient: 'Sufficient', marginal: 'Marginal', deficit: 'Deficit', critical: 'Critical',
};
const STATUS_CLASS: Record<SufficiencyStatus, string> = {
  sufficient: 'suff-sufficient', marginal: 'suff-marginal', deficit: 'suff-deficit', critical: 'suff-critical',
};

function StatusCell({ need }: { need?: SectorNeed }) {
  if (!need) return <td className="suff-cell suff-empty">—</td>;
  const pct = need.requirement > 0 ? Math.round((100 * need.stockOnHand) / need.requirement) : 100;
  return (
    <td className={`suff-cell ${STATUS_CLASS[need.status]}`} title={`${STATUS_LABEL[need.status]} — ${need.gap.toLocaleString('en-IN')} ${need.unit} short`}>
      <div className="suff-cell-pct">{pct}%</div>
      {need.gap > 0 && <div className="suff-cell-gap">-{need.gap.toLocaleString('en-IN')} {need.unit}</div>}
    </td>
  );
}

export function HumanitarianNeedsPanel({ needs, assumptions }: {
  needs: SectorNeed[];
  assumptions: { waterLitresPerPersonPerDay: number; foodKcalPerPersonPerDay: number; shelterM2PerPerson: number; maxPeoplePerToilet: number };
}) {
  const [showAssumptions, setShowAssumptions] = useState(false);
  const [drillSector, setDrillSector] = useState<SectorNeed['sector'] | null>(null);

  if (needs.length === 0) {
    return <EmptyState title="No humanitarian needs data yet" text="Waiting for the live engine to report village and camp populations." />;
  }

  const locationIds = [...new Map(needs.map((n) => [n.locationId, { id: n.locationId, name: n.locationName, kind: n.locationKind }])).values()]
    .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind.localeCompare(b.kind)));
  const byKey = new Map(needs.map((n) => [`${n.sector}:${n.locationId}`, n]));

  const deficitCount = needs.filter((n) => n.status === 'deficit' || n.status === 'critical').length;
  const drillRows = drillSector ? needs.filter((n) => n.sector === drillSector) : [];

  return (
    <Panel
      title="Humanitarian Needs"
      eyebrow={`${deficitCount} sector${deficitCount === 1 ? '' : 's'} in deficit or critical across all villages, camps and districts`}
      actions={
        <button type="button" className="app-ghost-btn btn-sm" onClick={() => setShowAssumptions((v) => !v)}>
          <Info size={13} /> {showAssumptions ? 'Hide' : 'Show'} planning assumptions
        </button>
      }
    >
      {showAssumptions && (
        <div className="callout callout-info" style={{ marginBottom: 14 }}>
          <div className="callout-icon"><Info size={16} /></div>
          <div>
            <div className="callout-title">Sphere Handbook minimum standards used here</div>
            <div className="callout-body">
              Water: {assumptions.waterLitresPerPersonPerDay} L/person/day · Food: {assumptions.foodKcalPerPersonPerDay} kcal/person/day ·
              {' '}Shelter: {assumptions.shelterM2PerPerson} m²/person covered space · Sanitation: max {assumptions.maxPeoplePerToilet} people/toilet.
              {' '}Health, non-food items and fuel link directly to real stock and hospital-bed state. Fuel/power, communications and
              evacuation transport are reported once per district (no meaningful per-village split in this data model) rather than
              inventing per-site numbers. Stock is tracked scenario-wide, not per camp, so each location&rsquo;s &ldquo;available&rdquo; share below
              is its population&rsquo;s share of the scenario-wide stock still on hand.
            </div>
          </div>
        </div>
      )}

      <div className="table-wrap">
        <table className="app-table compact suff-matrix">
          <thead>
            <tr>
              <th>Location</th>
              {SECTOR_ORDER.map((s) => <th key={s} className="is-clickable" onClick={() => setDrillSector(s)}>{SECTOR_LABEL[s]}</th>)}
            </tr>
          </thead>
          <tbody>
            {locationIds.map((loc) => (
              <tr key={loc.id}>
                <td style={{ fontWeight: 700 }}>{loc.name} <span className="suff-loc-kind">{loc.kind}</span></td>
                {SECTOR_ORDER.map((s) => <StatusCell key={s} need={byKey.get(`${s}:${loc.id}`)} />)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {drillSector && (
        <div className="kpi-well" style={{ marginTop: 16 }}>
          <div className="kpi-well-head">
            <h3 className="kpi-sec-title">{SECTOR_LABEL[drillSector]} — needed vs. available, by location</h3>
            <button type="button" className="app-ghost-btn btn-sm" onClick={() => setDrillSector(null)}>Close</button>
          </div>
          {drillRows.map((n) => {
            const pct = n.requirement > 0 ? Math.min(100, Math.round((100 * n.stockOnHand) / n.requirement)) : 100;
            return (
              <div key={n.locationId} style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                  <strong>{n.locationName}</strong>
                  <span className={STATUS_CLASS[n.status]}>{STATUS_LABEL[n.status]} · {n.responsibleAgency}{n.nextResupplyEtaHours !== undefined ? ` · ETA ${n.nextResupplyEtaHours}h` : ''}</span>
                </div>
                <div className="needs-bar-track"><div className="needs-bar-fill" style={{ width: `${pct}%` }} /></div>
                <div className="needs-bar-formula">{n.formula}</div>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
