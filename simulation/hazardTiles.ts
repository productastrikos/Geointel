import type { SimulationState } from './types.js';
import type { HazardMode } from '@shared';
import type { TileStatus, CoreTile } from './coreTiles.js';
import { logisticProgress, cycloneWindSpeedKmh, scenarioPhase } from './realism.js';
import { aftershockOutlook, quakeRainSlopeRisk, pct } from './compoundRisk.js';
import { rainThreshold } from './rainfallThreshold.js';

const TICKS_PER_HOUR = 400 / 72;
const ticksToHours = (ticks: number) => ticks / TICKS_PER_HOUR;

// Same inflection ticks `rules.ts`/`events.ts` script their own scenario timelines around — duplicated
// here per this codebase's convention (a tiny shared constant over a cross-file import) so this file
// never needs to import from rules.ts.
const CYCLONE_WARNING_TICK = 20;
const CYCLONE_LANDFALL_TICK = 180;
const FLOOD_RAIN_PEAK_TICK = 280;
const LANDSLIDE_SLIDE_TRIGGER_TICK = 100;
const SEISMIC_GOLDEN_WINDOW_TICKS = 400; // this scenario's compressed stand-in for 72 real hours

export interface HazardHeaderTile {
  id: string;
  label: string;
  status: TileStatus;
  reason: string;
  fields: { label: string; value: string }[];
  /** Set only when a real drill-down exists for this header (currently flood's river gauges, by
   * basin) — the client only renders the header as clickable when this is present. */
  drillDownKind?: string;
  /** Landslide/seismic: 72h rainfall against the slope-failure limit, for the map's rain overlay. */
  rain?: { mm72: number; limitMm: number; ratio: number };
  /** The map's event-status badge for this hazard (absent once the scenario is resolved/inactive). */
  badge?: EventBadge;
}

/** One badge at the top of the map. Red always blinks. */
export interface EventBadge { text: string; tone: 'blue' | 'amber' | 'red'; blink: boolean }

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

// ---- Rescue-asset classification (one source, shared with drillDowns.ts's own breakdown — never a
// second, independently-drifting copy of this regex) ----

export type RescueAssetKind = 'boat' | 'helicopter' | 'vehicle' | 'equipment' | 'team';

/** What counts as a "rescue asset" for the Response Capacity tile — the things that actually carry a
 * response out. The original boats/helicopters/vehicles-only rule read 0 on Seismic (whose assets are
 * USAR kits, ambulances and search teams) and 1 on Landslide, so equipment sets and specialist/medical
 * teams count too. Still a deliberate SUBSET of `state.assets` (relief supplies, power and comms are not
 * rescue capacity) and separate from NDRF battalions, which the NDRF module counts. */
export function rescueAssetKind(category: string, name = ''): RescueAssetKind | undefined {
  if (/boat|craft/i.test(category)) return 'boat';
  if (/helicopter|air/i.test(category)) return 'helicopter';
  if (/vehicle|truck|transport|logistics|heavy equipment/i.test(category) || /ambulance/i.test(name)) return 'vehicle';
  if (/specialist/i.test(category) || (/medical/i.test(category) && /team/i.test(name))) return 'team';
  if (/^equipment$/i.test(category)) return 'equipment';
  return undefined;
}

const RESCUE_KIND_NAMES: Record<RescueAssetKind, [string, string]> = {
  boat: ['boat', 'boats'], helicopter: ['helicopter', 'helicopters'], vehicle: ['vehicle', 'vehicles'],
  equipment: ['equipment set', 'equipment sets'], team: ['specialist team', 'specialist teams'],
};
export const RESCUE_KINDS = Object.keys(RESCUE_KIND_NAMES) as RescueAssetKind[];
/** "1 vehicle", "2 vehicles". */
export function rescueKindCount(kind: RescueAssetKind, n: number): string {
  return `${n} ${RESCUE_KIND_NAMES[kind][n === 1 ? 0 : 1]}`;
}

// ---- Shared village-level helpers (brief rule 3: quantify rescue in villages/sites, never people) ----

function isVillageStranded(v: SimulationState['villages'][number]): boolean {
  return v.cutOff || v.missing > 0 || v.population - v.evacuated - v.rescued > 0;
}
function isVillageCleared(v: SimulationState['villages'][number]): boolean {
  return v.population > 0 && !isVillageStranded(v) && (v.rescued > 0 || v.evacuated > 0);
}

// =================================================================================================
// FLOOD
// =================================================================================================

function floodHeaderTile(state: SimulationState): HazardHeaderTile {
  const rl = state.riverLevel;
  if (!rl) return { id: 'flood_header', label: 'River Level', status: 'green', reason: 'No river gauge data.', fields: [] };
  const pctOfDanger = Math.round((rl.current / rl.dangerMark) * 100);
  const gauges = state.sensors.filter((s) => s.kind === 'river');
  const ticksToRainPeak = Math.max(0, FLOOD_RAIN_PEAK_TICK + 50 - state.tick);
  const hoursToPeak = state.tick < FLOOD_RAIN_PEAK_TICK + 50 ? Math.round(ticksToHours(ticksToRainPeak)) : 0;

  const fields = gauges.map((g) => {
    // Real per-gauge variation derived from the one real driving value (rl.current), not an
    // independently-fabricated second number — a stable per-gauge offset, never re-rolled.
    const factor = 0.85 + (hashStr(g.id) % 30) / 100;
    const level = rl.current * factor;
    return { label: g.name, value: `${level.toFixed(2)}m (${Math.round((level / rl.dangerMark) * 100)}% of danger mark)` };
  });
  fields.push({ label: 'Hours to expected peak', value: hoursToPeak > 0 ? `${hoursToPeak}h` : 'Past peak' });

  const status: TileStatus = pctOfDanger >= 140 ? 'red' : pctOfDanger >= 100 ? 'amber' : 'green';
  return {
    id: 'flood_header', label: 'River Level vs Danger Mark', status,
    reason: pctOfDanger >= 100 ? `${pctOfDanger}% of danger mark — river has crossed it.` : `${pctOfDanger}% of danger mark.`,
    fields, drillDownKind: 'flood_header',
  };
}

function floodTiles(state: SimulationState): CoreTile[] {
  const stranded = state.villages.filter(isVillageStranded);
  const cleared = state.villages.filter(isVillageCleared);
  const affectedTotal = cleared.length + stranded.length;
  const strandedPct = affectedTotal > 0 ? Math.round((100 * stranded.length) / affectedTotal) : 0;
  const villagesTile: CoreTile = {
    id: 'villages_awaiting_rescue', label: 'Villages Awaiting Rescue',
    status: stranded.length === 0 ? 'green' : stranded.length <= 2 ? 'amber' : 'red',
    reason: stranded.length === 0 ? 'All stranded villages cleared.' : `${stranded.length} village${stranded.length === 1 ? '' : 's'} still stranded.`,
    value: `${stranded.length} villages (${strandedPct}% of affected)`, sub: `${cleared.length} cleared of ${affectedTotal} affected`,
    drillDownKind: 'villages_awaiting_rescue',
  };

  const roads = state.roads.filter((r) => r.kind === 'road');
  const openRoads = roads.filter((r) => r.status === 'open');
  const cutoffCount = state.cutoffVillages.length;
  const routesTile: CoreTile = {
    id: 'routes_open', label: 'Routes Open',
    status: cutoffCount === 0 && openRoads.length === roads.length ? 'green' : cutoffCount > 3 ? 'red' : 'amber',
    reason: cutoffCount > 0 ? `${cutoffCount} village${cutoffCount === 1 ? '' : 's'} cut off.` : 'Key routes open.',
    value: `${openRoads.length}/${roads.length} key routes open`, sub: `${cutoffCount} villages cut off`,
    drillDownKind: 'routes_open',
  };

  return [villagesTile, routesTile];
}

// =================================================================================================
// CYCLONE
// =================================================================================================

export type CyclonePhase = 'pre_landfall' | 'post_landfall';

export function cyclonePhase(state: SimulationState): CyclonePhase {
  return state.tick < CYCLONE_LANDFALL_TICK ? 'pre_landfall' : 'post_landfall';
}

function windCategory(kmh: number): string {
  if (kmh >= 222) return 'Super Cyclonic Storm';
  if (kmh >= 166) return 'Very Severe Cyclonic Storm';
  if (kmh >= 118) return 'Severe Cyclonic Storm';
  if (kmh >= 89) return 'Cyclonic Storm';
  return 'Deep Depression';
}

function cycloneHeaderTile(state: SimulationState): HazardHeaderTile {
  const windKmh = Math.round(cycloneWindSpeedKmh(state.tick, CYCLONE_LANDFALL_TICK));
  const ticksToLandfall = Math.max(0, CYCLONE_LANDFALL_TICK - state.tick);
  const hoursToLandfall = Math.round(ticksToHours(ticksToLandfall));
  // Distance to coast: a real, deterministic countdown from a fixed starting distance to 0 exactly
  // at the scripted landfall tick — not re-derived independently from wind, which would let the two
  // disagree about timing.
  const startDistanceKm = 350;
  const distanceKm = Math.round(startDistanceKm * Math.min(1, ticksToLandfall / CYCLONE_LANDFALL_TICK));
  const surgeM = Math.round((windKmh / 160) * 3 * 10) / 10;
  const landfallPoint = state.districts[0]?.name ?? 'the coast';

  // Fix Round F item 4 — a post-landfall weakened reading like "Deep Depression, 60 km/h" shown next
  // to a still-high stranded-people count (accumulated impact from the storm's actual PEAK intensity,
  // which this label never mentioned) read as an unexplained contradiction. `cycloneWindSpeedKmh`'s
  // own gaussian-bump formula always peaks at exactly 160 km/h at the scripted landfall tick (see its
  // doc comment) — computing that same peak here, generically rather than a hardcoded number, and
  // showing the honest "Landfall: X → weakened to Y" progression once the storm has genuinely eased
  // makes the severity history visible instead of only ever showing the instant reading.
  const peakWindKmh = Math.round(cycloneWindSpeedKmh(CYCLONE_LANDFALL_TICK, CYCLONE_LANDFALL_TICK));
  const peakCategory = windCategory(peakWindKmh);
  const currentCategory = windCategory(windKmh);
  const weakened = cyclonePhase(state) === 'post_landfall' && currentCategory !== peakCategory;
  const categoryValue = weakened ? `Landfall: ${peakCategory} → weakened to ${currentCategory}` : currentCategory;

  const status: TileStatus = windKmh >= 166 ? 'red' : windKmh >= 118 ? 'amber' : 'green';
  return {
    id: 'cyclone_header', label: 'Storm', status,
    reason: `${categoryValue}, ${windKmh} km/h sustained winds.`,
    fields: [
      { label: 'Category', value: categoryValue },
      { label: 'Max sustained wind', value: `${windKmh} km/h` },
      { label: 'Distance to coast', value: cyclonePhase(state) === 'pre_landfall' ? `${distanceKm} km` : 'Made landfall' },
      { label: 'Hours to landfall', value: cyclonePhase(state) === 'pre_landfall' ? `${hoursToLandfall}h` : 'Landfall occurred' },
      { label: 'Expected landfall point', value: `Near ${landfallPoint}` },
      { label: 'Forecast storm surge', value: `${surgeM} m` },
    ],
  };
}

function cycloneTiles(state: SimulationState): CoreTile[] {
  return cyclonePhase(state) === 'pre_landfall' ? cyclonePreLandfallTiles(state) : cyclonePostLandfallTiles(state);
}

/** Districts stand in for taluka-level grouping (brief follow-up: "by taluka") — this fixture's data
 * model has no finer taluka entity than district (Jamnagar/Porbandar/Kutch/Devbhumi Dwarka/Gir
 * Somnath), so district is the real, honestly-labelled grouping used wherever "by taluka" is asked
 * for, rather than fabricating a taluka layer this scenario doesn't actually have. */
export function nearestDistrictName(state: SimulationState, pos: readonly [number, number]): string {
  let best = state.districts[0]?.name ?? 'Unknown';
  let bestD = Infinity;
  for (const d of state.districts) {
    const dd = haversineKmLocal(pos, d.center);
    if (dd < bestD) { bestD = dd; best = d.name; }
  }
  return best;
}

function cyclonePreLandfallTiles(state: SimulationState): CoreTile[] {
  const progress = logisticProgress(state.tick, CYCLONE_WARNING_TICK, CYCLONE_LANDFALL_TICK);
  const totalVulnerable = state.villages.reduce((s, v) => s + v.vulnerable, 0);
  const totalEvacuated = state.villages.reduce((s, v) => s + Math.min(v.vulnerable, v.evacuated), 0);
  const evacPct = totalVulnerable > 0 ? Math.round((100 * totalEvacuated) / totalVulnerable) : 100;
  const evacTile: CoreTile = {
    id: 'surge_zone_evacuation', label: 'Coastal Villages Evacuated vs Plan (by Taluka)',
    status: evacPct >= 80 ? 'green' : evacPct >= 50 ? 'amber' : 'red',
    reason: `${evacPct}% of the vulnerable coastal population evacuated, by taluka.`,
    value: `${evacPct}% evacuated`, sub: `Target ${Math.round(progress * 100)}% by now`,
    drillDownKind: 'surge_zone_evacuation',
  };

  const boats = state.fishingBoats ?? { atSea: 0, returned: 0, totalRegistered: 0 };
  const boatsTile: CoreTile = {
    id: 'fishing_boats_at_sea', label: 'Fishing Boats & Fishermen Accounted For',
    status: boats.atSea === 0 ? 'green' : boats.atSea / Math.max(1, boats.totalRegistered) <= 0.15 ? 'amber' : 'red',
    reason: boats.atSea === 0 ? 'Entire registered fleet accounted for ashore.' : `${boats.atSea} boats still at sea — Coast Guard/Navy SAR tasked.`,
    value: `${boats.returned} returned / ${boats.atSea} at sea`, drillDownKind: 'fishing_boats_at_sea',
  };

  const ports = state.ports ?? [];
  const airstrips = state.infraPoints.filter((p) => p.kind === 'airstrip');
  const sitesTotal = ports.length + airstrips.length;
  const securedCount = ports.filter((p) => p.secured).length + airstrips.filter((p) => p.status === 'open').length;
  const portsTile: CoreTile = {
    id: 'ports_secured', label: 'Ports & Airstrips Secured (Kandla, Mundra, Okha, Porbandar)',
    status: securedCount === sitesTotal ? 'green' : securedCount >= sitesTotal * 0.5 ? 'amber' : 'red',
    reason: `${securedCount} of ${sitesTotal} ports/airstrips secured.`,
    value: `${securedCount}/${sitesTotal} secured`, drillDownKind: 'ports_secured',
  };

  return [evacTile, boatsTile, portsTile];
}

function cyclonePostLandfallTiles(state: SimulationState): CoreTile[] {
  const stranded = state.villages.filter(isVillageStranded);
  const cleared = state.villages.filter(isVillageCleared);
  const affectedTotal = cleared.length + stranded.length;
  const strandedPct = affectedTotal > 0 ? Math.round((100 * stranded.length) / affectedTotal) : 0;
  const villagesTile: CoreTile = {
    id: 'coastal_villages_awaiting_rescue', label: 'Coastal Villages Awaiting Rescue (Storm Surge)',
    status: stranded.length === 0 ? 'green' : stranded.length <= 2 ? 'amber' : 'red',
    reason: stranded.length === 0 ? 'All storm-surge-flooded villages cleared.' : `${stranded.length} village${stranded.length === 1 ? '' : 's'} still flooded by storm surge.`,
    value: `${stranded.length} villages (${strandedPct}% of affected)`, sub: `${cleared.length} cleared of ${affectedTotal} affected`,
    drillDownKind: 'coastal_villages_awaiting_rescue',
  };

  const hoursSinceLandfall = ticksToHours(Math.max(0, state.tick - CYCLONE_LANDFALL_TICK));
  const avgRestored = state.utilities.length > 0 ? state.utilities.reduce((s, u) => s + u.restoredShare, 0) / state.utilities.length : 100;
  const planPct = hoursSinceLandfall >= 72 ? 90 : hoursSinceLandfall >= 24 ? 50 + ((hoursSinceLandfall - 24) / 48) * 40 : (hoursSinceLandfall / 24) * 50;
  const powerTile: CoreTile = {
    id: 'power_restored', label: 'Power Restoration (Feeders/Substations, PGVCL)',
    status: avgRestored >= planPct ? 'green' : avgRestored >= planPct - 15 ? 'amber' : 'red',
    reason: `${Math.round(avgRestored)}% of feeders/substations restored vs ${Math.round(planPct)}% planned at ${Math.round(hoursSinceLandfall)}h.`,
    value: `${Math.round(avgRestored)}% restored`, sub: `Plan: 50% @24h, 90% @72h`, drillDownKind: 'power_restored',
  };

  // Telecom restoration tracks the same power-outage/restoration curve (one real driving signal in
  // this data model — no separate telecom-tower simulation), given a stable per-district variation
  // so it's never an identical twin of the power figure, rather than a second fabricated mechanism.
  const telecomRestored = state.utilities.length > 0
    ? state.utilities.reduce((s, u) => s + Math.min(100, Math.max(0, u.restoredShare + (hashStr(`${u.district}:telecom`) % 11) - 5)), 0) / state.utilities.length
    : 100;
  const telecomTile: CoreTile = {
    id: 'telecom_restored', label: 'Telecom Towers Restored',
    status: telecomRestored >= planPct ? 'green' : telecomRestored >= planPct - 15 ? 'amber' : 'red',
    reason: `${Math.round(telecomRestored)}% of telecom towers restored vs ${Math.round(planPct)}% planned at ${Math.round(hoursSinceLandfall)}h.`,
    value: `${Math.round(telecomRestored)}% restored`, drillDownKind: 'telecom_restored',
  };

  const roads = state.roads.filter((r) => r.kind === 'road');
  const openRoads = roads.filter((r) => r.status === 'open').length;
  const roadsTile: CoreTile = {
    id: 'road_clearance', label: 'Road Clearance (NH & Coastal Roads)',
    status: openRoads === roads.length ? 'green' : state.cutoffVillages.length > 2 ? 'red' : 'amber',
    reason: `${openRoads}/${roads.length} roads clear of fallen trees/debris.`,
    value: `${openRoads}/${roads.length} roads open`, sub: `${state.cutoffVillages.length} villages cut off`,
    drillDownKind: 'road_clearance',
  };

  const ports = state.ports ?? [];
  const airstrips = state.infraPoints.filter((p) => p.kind === 'airstrip');
  const sitesTotal = ports.length + airstrips.length;
  const reopened = ports.filter((p) => p.secured).length + airstrips.filter((p) => p.status === 'open').length;
  const portsTile: CoreTile = {
    id: 'ports_airstrips_reopened', label: 'Ports & Airstrips Reopened (Kandla, Mundra, Okha, Porbandar)',
    status: reopened === sitesTotal ? 'green' : 'amber',
    reason: `${reopened}/${sitesTotal} ports/airstrips reopened to traffic.`,
    value: `${reopened}/${sitesTotal} reopened`, drillDownKind: 'ports_airstrips_reopened',
  };

  return [villagesTile, powerTile, telecomTile, roadsTile, portsTile];
}

// =================================================================================================
// LANDSLIDE
// =================================================================================================

export type LandslidePhase = 'warning' | 'after_slide';

export function landslidePhase(state: SimulationState): LandslidePhase {
  return state.tick < LANDSLIDE_SLIDE_TRIGGER_TICK ? 'warning' : 'after_slide';
}

function landslideHeaderTile(state: SimulationState): HazardHeaderTile {
  const rain = state.rainfall ?? { last24hMm: 0, last72hMm: 0, alertLevelMm: 200 };
  const status: TileStatus = rain.last72hMm >= rain.alertLevelMm ? 'red' : rain.last72hMm >= rain.alertLevelMm * 0.7 ? 'amber' : 'green';
  return {
    id: 'landslide_header', label: 'Cumulative Rainfall', status,
    reason: rain.last72hMm >= rain.alertLevelMm ? `72h rainfall (${rain.last72hMm}mm) has crossed the alert level.` : `72h rainfall at ${Math.round((rain.last72hMm / rain.alertLevelMm) * 100)}% of alert level.`,
    fields: [
      { label: 'Last 24h', value: `${rain.last24hMm} mm` },
      { label: 'Last 72h', value: `${rain.last72hMm} mm` },
      { label: 'Alert level (72h)', value: `${rain.alertLevelMm} mm` },
    ],
  };
}

function landslideTiles(state: SimulationState): CoreTile[] {
  return landslidePhase(state) === 'warning' ? landslideWarningTiles(state) : landslideAfterSlideTiles(state);
}

function landslideWarningTiles(state: SimulationState): CoreTile[] {
  const rain = state.rainfall ?? { last24hMm: 0, last72hMm: 0, alertLevelMm: 200 };
  const saturationPct = Math.min(100, Math.round((rain.last72hMm / rain.alertLevelMm) * 90));
  const satTile: CoreTile = {
    id: 'soil_moisture_saturation', label: 'Soil Moisture Saturation',
    status: saturationPct < 60 ? 'green' : saturationPct <= 80 ? 'amber' : 'red',
    reason: `${saturationPct}% saturated.`, value: `${saturationPct}%`, drillDownKind: 'soil_moisture_saturation',
  };

  const alerts = state.landslideAlerts ?? [];
  const alertsTile: CoreTile = {
    id: 'active_landslide_alerts', label: 'Active Landslide Alerts',
    status: alerts.some((a) => a.level === 'danger') ? 'red' : alerts.some((a) => a.level === 'warning') ? 'amber' : 'green',
    reason: `${alerts.length} active alert zone${alerts.length === 1 ? '' : 's'}.`,
    value: `${alerts.length} alerts`, sub: alerts.map((a) => `${a.district}: ${a.level}`).join(', '),
    drillDownKind: 'active_landslide_alerts',
  };

  const settlementsAtRisk = state.villages.filter((v) => alerts.some((a) => haversineKmLocal(v.pos, a.center) <= a.radiusKm));
  const settlementsTile: CoreTile = {
    id: 'settlements_at_risk', label: 'Settlements at Risk',
    status: settlementsAtRisk.length === 0 ? 'green' : settlementsAtRisk.length <= 2 ? 'amber' : 'red',
    reason: `${settlementsAtRisk.length} settlement${settlementsAtRisk.length === 1 ? '' : 's'} inside an alert zone.`,
    value: `${settlementsAtRisk.length} settlements`, drillDownKind: 'settlements_at_risk',
  };

  const roadsAtRisk = state.roads.filter((r) => alerts.some((a) => haversineKmLocal(r.path[0], a.center) <= a.radiusKm));
  const hospitalsAtRisk = state.hospitals.filter((h) => alerts.some((a) => haversineKmLocal(h.pos, a.center) <= a.radiusKm));
  const infraCount = roadsAtRisk.length + hospitalsAtRisk.length;
  const infraTile: CoreTile = {
    id: 'critical_infrastructure_at_risk', label: 'Critical Infrastructure at Risk',
    status: infraCount === 0 ? 'green' : infraCount <= 3 ? 'amber' : 'red',
    reason: `${roadsAtRisk.length} road/bridge section${roadsAtRisk.length === 1 ? '' : 's'}, ${hospitalsAtRisk.length} hospital${hospitalsAtRisk.length === 1 ? '' : 's'} inside alert zones.`,
    value: `${infraCount} items at risk`, drillDownKind: 'critical_infrastructure_at_risk',
  };

  return [satTile, alertsTile, settlementsTile, infraTile];
}

function landslideAfterSlideTiles(state: SimulationState): CoreTile[] {
  const slideSites = state.incidents.filter((i) => i.type === 'trapped_people' || i.type === 'inaccessible_village');
  const clearedSites = slideSites.filter((i) => i.status === 'closed');
  const sitesTile: CoreTile = {
    id: 'search_sites_cleared', label: 'Search Sites Cleared',
    status: slideSites.length === 0 || clearedSites.length === slideSites.length ? 'green' : 'amber',
    reason: `${clearedSites.length} of ${slideSites.length} slide sites cleared.`,
    value: `${clearedSites.length}/${slideSites.length} cleared`, drillDownKind: 'search_sites_cleared',
  };

  const openRoads = state.roads.filter((r) => r.status === 'open').length;
  const corridorsTile: CoreTile = {
    id: 'key_corridors_open', label: 'Key Corridors Open',
    status: openRoads === state.roads.length ? 'green' : state.cutoffVillages.length > 2 ? 'red' : 'amber',
    reason: `${openRoads}/${state.roads.length} corridors open, ${state.cutoffVillages.length} villages cut off.`,
    value: `${openRoads}/${state.roads.length} open`, sub: `${state.cutoffVillages.length} villages cut off`,
    drillDownKind: 'key_corridors_open',
  };

  return [sitesTile, corridorsTile];
}

function haversineKmLocal(a: readonly [number, number], b: readonly [number, number]): number {
  const R = 6371;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLng = ((b[1] - a[1]) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

// =================================================================================================
// SEISMIC
// =================================================================================================

/** "12 logged (max M3.9)" from the real tremor log (simulation/tremors.ts). */
function tremorSummary(state: SimulationState): string {
  const t = state.tremors ?? [];
  if (t.length === 0) return 'None yet';
  return `${t.length} logged (max M${Math.max(...t.map((m) => m.magnitude)).toFixed(1)})`;
}

function seismicHeaderTile(state: SimulationState): HazardHeaderTile {
  const shock = state.mainShock ?? { magnitude: 0, depthKm: 0, epicenter: state.districts[0]?.center ?? [0, 0] };
  const strongAftershocks = state.aftershocks.filter((a) => a.magnitude >= 5);
  const maxAftershock = state.aftershocks.length > 0 ? Math.max(...state.aftershocks.map((a) => a.magnitude)) : 0;
  const secondaryHazards: string[] = [];
  if (state.cutoffVillages.length > 0) secondaryHazards.push('landslides on hill roads');
  if (strongAftershocks.length > 0) secondaryHazards.push('repeated structural shaking');
  return {
    id: 'seismic_header', label: 'Quake', status: shock.magnitude >= 7 ? 'red' : shock.magnitude >= 6 ? 'amber' : 'green',
    reason: `M${shock.magnitude.toFixed(1)} main shock, ${state.aftershocks.length} aftershock${state.aftershocks.length === 1 ? '' : 's'} recorded.`,
    fields: [
      { label: 'Magnitude', value: `M${shock.magnitude.toFixed(1)}` },
      { label: 'Aftershocks', value: `${state.aftershocks.length} (max M${maxAftershock.toFixed(1)})` },
      { label: 'Tremors', value: tremorSummary(state) },
      { label: 'Depth', value: `${shock.depthKm} km` },
      { label: 'Epicentre', value: `${shock.epicenter[0].toFixed(2)}, ${shock.epicenter[1].toFixed(2)}` },
      { label: 'Secondary hazards', value: secondaryHazards.length > 0 ? secondaryHazards.join(', ') : 'None reported' },
    ],
  };
}

function seismicTiles(state: SimulationState): CoreTile[] {
  const sites = state.incidents.filter((i) => i.type === 'structure_collapse' || i.type === 'trapped_under_debris');
  const clearedSites = sites.filter((i) => i.status === 'closed');
  const onSiteTeams = state.ndrfTeams.filter((t) => t.status === 'On-site').length;
  const hoursLeft = Math.max(0, Math.round(ticksToHours(SEISMIC_GOLDEN_WINDOW_TICKS - state.tick)));
  const sitesTile: CoreTile = {
    id: 'search_rescue_sites', label: 'Search & Rescue Sites',
    status: hoursLeft === 0 && clearedSites.length < sites.length ? 'red' : sites.length === 0 || clearedSites.length === sites.length ? 'green' : 'amber',
    reason: `${clearedSites.length}/${sites.length} sites cleared, ${onSiteTeams} with a team on site, ${hoursLeft}h left in the 72h window.`,
    value: `${clearedSites.length}/${sites.length} cleared`, sub: `${onSiteTeams} with team on site · ${hoursLeft}h left`,
    drillDownKind: 'search_rescue_sites',
  };

  const assessed = state.structuresAssessed ?? { total: 0, assessed: 0 };
  const pctAssessed = assessed.total > 0 ? Math.round((100 * assessed.assessed) / assessed.total) : 0;
  const hashBase = (seed: string) => hashStr(seed) % 100;
  const collapsedFrac = 0.04 + hashBase('collapsed') / 2000;
  const severeFrac = 0.1 + hashBase('severe') / 1000;
  const collapsed = Math.round(assessed.assessed * collapsedFrac);
  const severe = Math.round(assessed.assessed * severeFrac);
  const partial = Math.max(0, assessed.assessed - collapsed - severe);
  const unsafe = collapsed + severe;
  const buildingsTile: CoreTile = {
    id: 'buildings_damaged', label: 'Buildings Damaged',
    status: unsafe > assessed.assessed * 0.3 ? 'red' : unsafe > 0 ? 'amber' : 'green',
    reason: `${collapsed} collapsed, ${severe} severe, ${partial} partial — ${pctAssessed}% of area assessed.`,
    value: `${unsafe} unsafe of ${assessed.assessed} assessed`, sub: `${pctAssessed}% area assessed`,
    drillDownKind: 'buildings_damaged',
  };

  const bridges = state.roads.filter((r) => r.kind === 'bridge');
  const roadsOnly = state.roads.filter((r) => r.kind === 'road');
  const airstrips = state.infraPoints.filter((p) => p.kind === 'airstrip');
  const avgUtilRestored = state.utilities.length > 0 ? Math.round(state.utilities.reduce((s, u) => s + u.restoredShare, 0) / state.utilities.length) : 100;
  const lifelineGroups: { name: string; working: number; total: number }[] = [
    { name: 'Roads', working: roadsOnly.filter((r) => r.status === 'open').length, total: roadsOnly.length },
    { name: 'Bridges', working: bridges.filter((r) => r.status === 'open').length, total: bridges.length },
    { name: 'Power', working: avgUtilRestored, total: 100 },
    { name: 'Water', working: avgUtilRestored, total: 100 },
    { name: 'Telecom', working: avgUtilRestored, total: 100 },
    { name: 'Airstrips', working: airstrips.filter((p) => p.status === 'open').length, total: airstrips.length },
  ].filter((g) => g.total > 0);
  const worst = [...lifelineGroups].sort((a, b) => a.working / a.total - b.working / b.total)[0];
  const lifelinesTile: CoreTile = {
    id: 'infrastructure_lifelines', label: 'Infrastructure & Lifelines',
    status: !worst ? 'green' : worst.working / worst.total < 0.5 ? 'red' : worst.working / worst.total < 0.9 ? 'amber' : 'green',
    reason: worst ? `${worst.name} worst affected: ${worst.working}/${worst.total}.` : 'No lifeline data.',
    value: worst ? `${worst.name}: ${worst.working}/${worst.total}` : '—',
    sub: lifelineGroups.map((g) => `${g.name} ${g.working}/${g.total}`).join(' · '),
    drillDownKind: 'infrastructure_lifelines',
  };

  const functioningHospitals = Math.max(0, state.hospitals.length - Math.round(state.hospitals.length * collapsedFrac));
  const patientsWaiting = state.assistanceRequests.filter((r) => r.assistanceType === 'medical_team' && r.status !== 'completed' && r.status !== 'rejected' && r.status !== 'unavailable').length;
  const medicalTile: CoreTile = {
    id: 'medical_capacity', label: 'Medical Capacity',
    status: patientsWaiting === 0 ? 'green' : patientsWaiting <= 3 ? 'amber' : 'red',
    reason: `${functioningHospitals}/${state.hospitals.length} hospitals functioning, ${patientsWaiting} awaiting transport.`,
    value: `${functioningHospitals}/${state.hospitals.length} hospitals`, sub: `${patientsWaiting} awaiting transport`,
    drillDownKind: 'medical_capacity',
  };

  // Forward-looking tiles (compoundRisk.ts) — what may happen next, not what already has.
  const tiles = [sitesTile, buildingsTile, lifelinesTile, medicalTile];
  const outlook = aftershockOutlook(state);
  if (outlook) {
    const p24 = pct(outlook.windows[0].probability);
    const p72 = pct(outlook.windows[1].probability);
    tiles.push({
      id: 'aftershock_outlook', label: 'Aftershock Outlook (forecast)',
      status: p24 >= 50 ? 'red' : p24 >= 20 ? 'amber' : 'green',
      reason: `${p24}% chance of an M${outlook.minMagnitude}+ aftershock in the next 24h, ${p72}% in 72h (generic Reasenberg–Jones model).`,
      value: `${p24}% in 24h`, sub: `${p72}% in 72h · M${outlook.minMagnitude}+`,
      drillDownKind: 'aftershock_outlook',
    });
  }
  const slope = quakeRainSlopeRisk(state);
  if (slope) {
    tiles.push({
      id: 'quake_rain_slope', label: 'Landslide Risk — Quake + Rain',
      status: slope.level === 'critical' ? 'red' : slope.level === 'high' || slope.level === 'watch' ? 'amber' : 'green',
      reason: `72h rain ${slope.rain72hMm}mm vs a ${slope.effectiveAlertMm}mm alert level${slope.weakened ? ` (${slope.reductionPct}% lower on quake-shaken slopes)` : ''}.`,
      value: slope.level === 'low' ? 'Low' : slope.level === 'watch' ? 'Watch' : slope.level === 'high' ? 'High' : 'Critical',
      sub: `${slope.rain72hMm}/${slope.effectiveAlertMm} mm in 72h`,
      drillDownKind: 'quake_rain_slope',
    });
  }
  return tiles;
}

// =================================================================================================


/** The storm has no name in the scenario data, so the badge names the scenario area. */
const CYCLONE_NAME = 'Saurashtra–Kutch';

/** Saffir-Simpson category from sustained wind (km/h); 0 = tropical storm / depression. */
function saffirSimpson(kmh: number): number {
  return kmh >= 252 ? 5 : kmh >= 209 ? 4 : kmh >= 178 ? 3 : kmh >= 154 ? 2 : kmh >= 119 ? 1 : 0;
}

/** The event badge text/colour for the active hazard, from the same live state as every other tile; undefined
 * when the scenario is resolved. A scenario in Recovery stays shown only while its own measure is still
 * elevated (river/rain within 25% of the limit, storm still at tropical-storm strength, a strong aftershock). */
function deriveEventBadge(state: SimulationState): EventBadge | undefined {
  const recovering = scenarioPhase(state) === 'recovery';
  const pctOf = (r: number) => Math.round(r * 100);
  switch (state.hazard) {
    case 'seismic': {
      const shock = state.mainShock;
      if (!shock) return undefined;
      const strongRecent = state.aftershocks.some((a) => a.magnitude >= 5 && state.tick - a.tick <= 150);
      if (recovering && !strongRecent) return undefined;
      const m = shock.magnitude;
      const tone = m >= 6 ? 'red' : m >= 5 ? 'amber' : 'blue';
      return { text: `Seismic activity · M${m.toFixed(1)} · Depth ${shock.depthKm}km`, tone, blink: tone === 'red' };
    }
    case 'flood': {
      const rl = state.riverLevel;
      if (!rl || rl.dangerMark <= 0) return undefined;
      const ratio = rl.current / rl.dangerMark;
      if (recovering && ratio < 0.75) return undefined;
      const tone = ratio >= 1 ? 'red' : ratio >= 0.75 ? 'amber' : 'blue';
      return { text: `Flood alert · River ${rl.current.toFixed(2)}m / ${rl.dangerMark.toFixed(2)}m (${pctOf(ratio)}%)${ratio >= 1 ? ' — danger level crossed' : ''}`, tone, blink: tone === 'red' };
    }
    case 'cyclone': {
      const kmh = Math.round(cycloneWindSpeedKmh(state.tick, CYCLONE_LANDFALL_TICK));
      if (recovering && kmh < 63) return undefined;
      const cat = saffirSimpson(kmh);
      const tone = cat >= 3 ? 'red' : cat >= 1 ? 'amber' : 'blue';
      return { text: `Cyclone ${CYCLONE_NAME} · ${cat >= 1 ? `Cat ${cat}` : kmh >= 63 ? 'Tropical storm' : 'Depression'} · Winds ${kmh}km/h`, tone, blink: tone === 'red' };
    }
    case 'landslide': {
      const t = rainThreshold(state);
      if (!t) return undefined;
      if (recovering && t.ratio < 0.75) return undefined;
      const tone = t.ratio >= 1 ? 'red' : t.ratio >= 0.75 ? 'amber' : 'blue';
      return { text: `Slope instability · Rainfall ${t.rain72hMm} / ${t.levelMm}mm (${pctOf(t.ratio)}%)${t.ratio >= 1 ? ' — limit crossed' : ''}`, tone, blink: tone === 'red' };
    }
  }
}

/** The hazard header tile — one per hazard, each with its own distinct fields (brief Stage 2). */
export function deriveHazardHeaderTile(state: SimulationState): HazardHeaderTile {
  const fn: Record<HazardMode, (s: SimulationState) => HazardHeaderTile> = {
    flood: floodHeaderTile, cyclone: cycloneHeaderTile, landslide: landslideHeaderTile, seismic: seismicHeaderTile,
  };
  const tile = fn[state.hazard](state);
  const rain = rainThreshold(state);
  return {
    ...tile,
    ...(rain ? { rain: { mm72: rain.rain72hMm, limitMm: rain.levelMm, ratio: rain.ratio } } : {}),
    badge: deriveEventBadge(state),
  };
}

/** The 3-6 hazard-specific tiles, phase-aware for cyclone (pre/post landfall) and landslide
 * (warning/after-slide) — brief Stage 2. */
export function deriveHazardTiles(state: SimulationState): CoreTile[] {
  const fn: Record<HazardMode, (s: SimulationState) => CoreTile[]> = {
    flood: floodTiles, cyclone: cycloneTiles, landslide: landslideTiles, seismic: seismicTiles,
  };
  return fn[state.hazard](state);
}
