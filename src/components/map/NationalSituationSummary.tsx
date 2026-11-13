import { Waves, Wind, Mountain, Activity } from 'lucide-react';
import type { HazardMode, ScenarioData } from '@shared';
import { hazardLabels } from '../../lib/hazardLabels';

const HAZARD_ICON: Record<HazardMode, typeof Waves> = { flood: Waves, cyclone: Wind, landslide: Mountain, seismic: Activity };
const ORDER: HazardMode[] = ['flood', 'cyclone', 'landslide', 'seismic'];

function Stat({ label, value, title }: { label: string; value: number; title?: string }) {
  return (
    <div className="nat-sit-stat" title={title}>
      <div className="nat-sit-stat-value astk-numeric">{value.toLocaleString('en-IN')}</div>
      <div className="nat-sit-stat-label">{label}</div>
    </div>
  );
}

/**
 * The national situation summary (brief §4): one compact card per configured scenario, never a single
 * summed total — flood/landslide/seismic are alternate what-if scenarios for the same state (Arunachal
 * Pradesh), not three simultaneous real disasters, so adding their figures together would overstate
 * what's actually happening. Each card shows that scenario's own real application data (its last REST
 * sync if it isn't the currently-selected hazard — only the selected one ticks live over WebSocket).
 */
export function NationalSituationSummary({
  allHazards, activeHazard, onSelectHazard,
}: {
  allHazards: { hazard: HazardMode; data?: ScenarioData; isLoading: boolean }[];
  activeHazard: HazardMode;
  onSelectHazard: (hazard: HazardMode) => void;
}) {
  return (
    <div className="nat-sit-row">
      {ORDER.map((hazard) => {
        const entry = allHazards.find((s) => s.hazard === hazard);
        const data = entry?.data;
        const Icon = HAZARD_ICON[hazard];
        const incidents = data?.liveIncidents?.filter((i) => i.status === 'open').length ?? 0;
        // Total Affected Population / Displaced Population were removed from the active KPI catalog
        // (KPI rebuild Stage 1 — replaced on-screen by the Core 5 tiles); this card's own population
        // figures now read straight off real district/NDRF state instead of a since-removed KPI.
        const affected = data?.districts.reduce((s, d) => s + d.populationAffected, 0) ?? 0;
        const evacuated = data?.kpis.find((k) => k.id === 'people_evacuated')?.value ?? 0;
        const teamsActive = data?.ndrfTeams.filter((t) => t.status === 'En-route' || t.status === 'On-site').length ?? 0;
        return (
          <button
            key={hazard} type="button"
            className={`nat-sit-card ${hazard === activeHazard ? 'is-active' : ''}`}
            onClick={() => onSelectHazard(hazard)}
          >
            <div className="nat-sit-card-head">
              <Icon size={14} />
              <div>
                <div className="nat-sit-card-title">{hazardLabels[hazard]}</div>
                <div className="nat-sit-card-region">{data?.region ?? (entry?.isLoading ? 'Loading…' : '—')}</div>
              </div>
            </div>
            <div className="nat-sit-stats">
              <Stat label="Incidents" value={incidents} />
              <Stat label="Affected" value={affected} />
              <Stat label="Evacuated" value={evacuated} />
              <Stat
                label="Teams active" value={teamsActive}
                title="NDRF teams currently En-route or On-site, by battalion — not the same count as the Rescue Assets Ready tile (boats/helicopters/vehicles) or the Resources & Assets module's All assets panel (every tracked asset, including engineering/medical/specialist categories)."
              />
            </div>
          </button>
        );
      })}
    </div>
  );
}
