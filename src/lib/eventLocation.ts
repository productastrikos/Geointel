import type { ReplayEvent } from '../api/queries';
import type { ScenarioData, LatLng } from '@shared';
import { eventLabel } from './eventLabels';

/** What the map should jump to and highlight for a selected timeline event — resolved from the
 * same real entities already on the scenario payload (incidents, villages, NDRF teams, assistance
 * requests, relief missions), never a fabricated position. Not every event kind has one: scenario-wide
 * events (warning issued, landfall, river rising, …) carry no entity/coordinate, so they resolve to
 * `null` and selecting one simply leaves the map on its current view. */
export interface EventMapTarget {
  pos: LatLng;
  label: string;
  detail: string;
}

export function locateEvent(e: ReplayEvent, scenario: ScenarioData): EventMapTarget | null {
  const label = eventLabel(e);
  switch (e.entityType) {
    case 'Incident': {
      const inc = scenario.liveIncidents?.find((i) => i.id === e.entityId);
      return inc ? { pos: inc.location.pos, label, detail: inc.location.placeName } : null;
    }
    case 'Village': {
      const v = scenario.settlements.find((s) => s.id === e.entityId);
      return v ? { pos: v.pos, label, detail: v.name } : null;
    }
    case 'NdrfTeam': {
      const t = scenario.ndrfTeams.find((n) => n.id === e.entityId);
      return t ? { pos: t.pos, label, detail: `${t.battalion} battalion` } : null;
    }
    case 'AssistanceRequest': {
      const req = scenario.assistanceRequests?.find((r) => r.id === e.entityId);
      const inc = req && scenario.liveIncidents?.find((i) => i.id === req.incidentId);
      return inc ? { pos: inc.location.pos, label, detail: inc.location.placeName } : null;
    }
    case 'RoutineMission': {
      const targetId = e.data.targetId as string | undefined;
      const assetId = e.data.assetId as string | undefined;
      const village = targetId ? scenario.settlements.find((s) => s.id === targetId) : undefined;
      const infra = targetId ? scenario.infraPoints.find((p) => p.id === targetId) : undefined;
      const asset = assetId ? scenario.movingAssets.find((m) => m.id === assetId) : undefined;
      const pos = village?.pos ?? infra?.pos ?? asset?.path?.[asset.path.length - 1];
      return pos ? { pos, label, detail: village?.name ?? infra?.name ?? (e.data.label as string | undefined) ?? 'Relief mission' } : null;
    }
    default:
      return null;
  }
}
