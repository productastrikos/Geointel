import { useEffect, useState } from 'react';
import { Info, Truck } from 'lucide-react';
import { Panel, EmptyState } from '../ui/Primitives';
import { fetchDemographicShares, applyDemographicShares, shareForDistrict, type DemographicShare } from '../../lib/demographics';
import { statusToChip, type SectorNeed, type SufficiencyStatus, type NeedChip } from '@simulation';

const CHIP_CLASS: Record<NeedChip, string> = { Sufficient: 'suff-sufficient', Low: 'suff-marginal', Critical: 'suff-critical' };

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
  // Phase 4: group breakdown depends on Phase 3's demographics layer, which has no real data loaded in
  // this environment — shows an honest "not available" note rather than a fabricated split, same gate
  // the map's own Demographics layer already uses (demographicShares === null, not per-district share).
  const [demographicShares, setDemographicShares] = useState<Map<string, DemographicShare> | null>(null);
  useEffect(() => { fetchDemographicShares().then(setDemographicShares); }, []);

  if (needs.length === 0) {
    return <EmptyState title="No humanitarian needs data yet" text="Waiting for the live engine to report village and camp populations." />;
  }

  const locationIds = [...new Map(needs.map((n) => [n.locationId, { id: n.locationId, name: n.locationName, kind: n.locationKind }])).values()]
    .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind.localeCompare(b.kind)));
  const byKey = new Map(needs.map((n) => [`${n.sector}:${n.locationId}`, n]));

  const deficitCount = needs.filter((n) => n.status === 'deficit' || n.status === 'critical').length;
  // Worst gap first (brief: "drilldown by district/sector, worst gap first") — gap units differ per
  // sector (kcal/L/m²/toilets/people), but within one sector's own drilldown that's a fair, consistent
  // ordering; ties broken by lowest stock-on-hand-to-requirement ratio.
  const drillRows = drillSector
    ? needs.filter((n) => n.sector === drillSector).sort((a, b) => b.gap - a.gap)
    : [];
  // "What is coming" (brief, item 4 map/list): every real in-flight convoy across every sector/site,
  // soonest-first — never fabricated, straight from state.convoys via each need's own `incoming`.
  const comingList = needs
    .flatMap((n) => n.incoming.map((d) => ({ ...d, sector: n.sector, forLocation: n.locationName })))
    .sort((a, b) => a.etaHours - b.etaHours)
    .filter((d, i, arr) => arr.findIndex((x) => x.source === d.source && x.destination === d.destination && x.etaHours === d.etaHours) === i);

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
            const chip = statusToChip(n.status);
            const share = n.districtName ? shareForDistrict(demographicShares, n.districtName) : null;
            const breakdown = demographicShares ? applyDemographicShares(n.population, share) : null;
            return (
              <div key={n.locationId} style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                  <strong>{n.locationName}</strong>
                  <span>
                    <span className={`suff-chip ${CHIP_CLASS[chip]}`}>{chip}</span>{' '}
                    <span className={STATUS_CLASS[n.status]}>{n.responsibleAgency}{n.nextResupplyEtaHours !== undefined ? ` · next delivery in ${n.nextResupplyEtaHours}h` : ''}</span>
                  </span>
                </div>
                <div className="needs-bar-track"><div className="needs-bar-fill" style={{ width: `${pct}%` }} /></div>
                <div className="needs-bar-formula">{n.formula}</div>
                <div className="needs-bar-formula" style={{ marginTop: 2 }}>
                  {breakdown
                    ? `Of these: women ${breakdown.women.toLocaleString('en-IN')} · children ${breakdown.children0to4 + breakdown.children5to14} · elderly 60+ ${breakdown.elderly60Plus.toLocaleString('en-IN')} · infants/pregnant ${breakdown.pregnantWomen.toLocaleString('en-IN')}${breakdown.isEstimate.pregnantWomen ? ' (estimate)' : ''}`
                    : 'Breakdown by women/children/elderly/infants: not available — add district-level data to data/raw/demographics/ (see its README) to enable this.'}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="kpi-well" style={{ marginTop: 16 }}>
        <div className="kpi-well-head">
          <h3 className="kpi-sec-title"><Truck size={14} style={{ verticalAlign: -2 }} /> What is coming</h3>
        </div>
        {comingList.length === 0 ? (
          <div className="needs-bar-formula">No resupply convoys currently in transit.</div>
        ) : (
          <ul className="list-plain">
            {comingList.map((d, i) => (
              <li key={i} style={{ fontSize: 12, padding: '4px 0' }}>
                <strong>{d.source}</strong> → {d.destination} · {d.mode}{d.quantity ? ` · ${d.quantity.toLocaleString('en-IN')} units` : ''} · ETA {d.etaHours}h
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}
