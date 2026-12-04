import type {
  LatLng, HazardMode, Severity, ScenarioData, Sensor, InfraLink, InfraPoint, UtilityStatus,
  Asset, StockItem, NdrfTeam, CommsMessage, Convoy, CutoffVillage, District, MovingAsset,
  AlertRecord, KpiThresholdInfo, IncidentRecord, AssistanceRequest,
} from '@shared';

/** The fixture shape the engine is seeded from — the initial-state baseline, not final numbers. */
export type ScenarioBaseline = Omit<ScenarioData, 'kpis'>;

export interface LiveVillage {
  id: string;
  name: string;
  pos: LatLng;
  kind: 'village' | 'town' | 'hospital' | 'shelter' | 'school-shelter';
  population: number;
  vulnerable: number;
  evacuated: number;
  rescued: number;
  /** People unaccounted for (distinct from `vulnerable` — not-yet-evacuated risk). Only ever decreases, as search-and-rescue resolves cases. */
  missing: number;
  /** Confirmed dead — only ever increases, stepped at shock events then trickling slowly from the missing pool (never from `rescued`). */
  casualties: number;
  warned: boolean;
  reliefDelivered: boolean;
  /** This village's own access roads (nearest by distance, computed once at init) — `cutOff` is true
   * only when every one of these is blocked, never from any unrelated road elsewhere blocking. */
  accessRoadIds: string[];
  cutOff: boolean;
  /** Hours to reach this village, given how many of its own access roads are currently blocked. */
  etaHrs: number;
  fishermenCount: number;
  fishermenAccountedFor: number;
}

export interface LiveSensor extends Sensor {
  value: number | null;
}

export interface LiveRoad extends InfraLink {
  blockedAtTick?: number;
  clearedAtTick?: number;
}

export type LiveInfraPoint = InfraPoint;

export interface LiveUtility extends UtilityStatus {
  /** 0-100, how much of this district's pre-hazard utility level has been restored. */
  restoredShare: number;
}

export interface LiveAsset extends Asset {
  /** Reserved available-forever so route-planning and tests always find a match (plan decision #7). */
  neverCycle?: boolean;
  deployedAtTick?: number;
}

export interface LiveStock extends StockItem {
  deliveredUnits: number;
  consumedUnits: number;
}

export interface LiveNdrfTeam extends NdrfTeam {
  dutyHours: number;
  firstRescueTick?: number;
  /** The team's home base — its seeded starting position, before any mission ever moves `pos` away
   * from it. Used to send a team back to base once a mission completes, so it can be re-tasked from
   * somewhere real rather than wherever it happened to stop. */
  basePos: LatLng;
  /** Set when this team is released after a mission (`releaseResource` in `assistance.ts`) — once
   * `tick - completedAtTick` passes a short stand-down cooldown, `advanceNdrfTeamReturns` (rules.ts)
   * returns the team to `'Assigned'` so it can be tasked again. A real NDRF/SDRF battalion doesn't
   * retire after one mission, and this scenario's small, fixed team roster otherwise permanently
   * drains to all-`'Completed'` the first time every team has been used once. */
  completedAtTick?: number;
  /** Cumulative, monotonic lifetime mission count — `missions_completed`'s real source. Deliberately
   * NOT derived from "how many teams currently show `status: 'Completed'`" any more, since that count
   * now goes back down every time a team recycles back to `'Assigned'`. */
  totalMissionsCompleted: number;
  /** The incident this team is currently tasked against, and its ETA for that mission — cleared when
   * the team is released. Unset for a team that has never been tasked, or is back on standby. */
  assignedIncidentId?: string;
  etaHours?: number;
}

/** A hospital settlement point, carried onto live state (the baseline fixture has no per-hospital bed
 * count — only `SimulationState.hospitalBeds`' scenario-wide aggregate, where it exists) so incidents
 * and other entities can link to a real hospital by id/position without inventing capacity numbers. */
export interface LiveHospital {
  id: string;
  name: string;
  pos: LatLng;
}

export interface LiveReliefCamp {
  id: string;
  name: string;
  pos: LatLng;
  capacity: number;
  /** villageId -> people assigned from that village. `occupancy` is always the sum of this ledger — never set independently. */
  assignedFrom: Record<string, number>;
  occupancy: number;
  washCompliant: boolean;
}

export interface LiveConvoy extends Convoy {
  progress: number;
  delivered: boolean;
  /** Running behind its own schedule — shown as "Delayed" instead of "In transit" in the Pending
   * deliveries table, so that table shows real status variety instead of every row saying the same
   * thing. Set once at creation, not re-rolled per tick. */
  delayed?: boolean;
  quantity?: number;
  dispatchedAtTick?: number;
  /** Which `LiveStock` item this convoy is actually carrying, so it delivers to that exact item on
   * arrival instead of a random one — only set for routine convoys that were given a real load. */
  stockId?: string;
}

export interface LiveSortie {
  id: string;
  kind: 'helicopter' | 'boat' | 'vehicle';
  planned: number;
  completed: number;
}

/** The generic inter-agency request flow's own stage pipeline (follow-up fix §1) — `need-`-id
 * (supply-gap) requests never set `stage`/`type`; they're a plain open/fulfilled flag instead. */
export type RequestStage = 'identified' | 'recommended' | 'awaiting_approval' | 'requested' | 'approved' | 'mobilising' | 'deployed' | 'completed';

/** A real inter-agency request with a response-time SLA — unfulfilled past `slaTicks` raises a
 * `request_overdue` alert (simulation/alerts.ts). */
export interface LiveRequest {
  id: string;
  agency: string;
  need: string;
  /** RFA/RFI/MEDEVAC/Air lift/Boats/Engineer equipment — only set for the generic flow, never for a
   * `need-`-id supply-gap request. */
  type?: string;
  stage?: RequestStage;
  createdAtTick: number;
  slaHours: number;
  slaTicks: number;
  fulfilled: boolean;
  fulfilledAtTick?: number;
}

export interface LiveMessage extends CommsMessage {
  sentAtTick: number;
  ackAtTick?: number;
}

export interface LiveTask {
  id: string;
  teamId: string;
  targetEtaHours: number;
  completed: boolean;
  withinTarget?: boolean;
}

export type EmergencyCallType = 'rescue' | 'medical' | 'food_water' | 'shelter';

/** The simulated emergency-call/SOS feed behind the "Emergency calls" core tile — a real, continuous
 * stream of incoming calls tied to real villages, answered over time at a rate the phase/severity of
 * the scenario drives, never a static or client-animated number. */
export interface LiveEmergencyCall {
  id: string;
  area: string;
  type: EmergencyCallType;
  pos: LatLng;
  receivedAtTick: number;
  answered: boolean;
  answeredAtTick?: number;
}

export interface Aftershock {
  tick: number;
  magnitude: number;
}

export interface LivePort {
  id: string;
  name: string;
  kind: 'port' | 'industrial';
  pos: LatLng;
  secured: boolean;
}

export interface LiveLandslideAlert {
  id: string;
  level: 'watch' | 'warning' | 'danger';
  district: string;
  center: LatLng;
  radiusKm: number;
  actionTaken: string;
}

export interface LiveLesson {
  id: string;
  closed: boolean;
  /** Carried from the baseline training/gap records at init, so lesson-derived rows (AAR's
   * Outstanding Recommendations table) never need a second lookup back into the baseline. */
  recommendation: string;
  gapTitle?: string;
}

export interface LiveTraining {
  id: string;
  planned: boolean;
  completed: boolean;
}

export type LiveCutoffVillage = CutoffVillage;

/** A routine background logistics/rescue run the engine dispatches itself (never user-initiated,
 * unlike `AssistanceRequest`) from real inventory assets — relief trucks to camps, boats/helicopters
 * to cut-off or needy villages, porter/medical teams on foot — so the map and the Resources table
 * never sit static during a demo. See `simulation/routineMissions.ts`. */
export interface LiveRoutineMission {
  id: string;
  label: string;
  visualKind: MovingAsset['kind'];
  assetId: string;
  assetName: string;
  moverId: string;
  originPos: LatLng;
  targetId: string;
  targetName: string;
  targetKind: 'village' | 'camp';
  /** Set only for missions that draw down a real stock item (relief/supply runs). */
  stockId?: string;
  status: 'en_route' | 'returning' | 'completed';
  startedAtTick: number;
  /** Reset at the turnaround (en_route → returning) — `advanceRoutineMissions`' own per-leg progress clock. */
  legStartedAtTick: number;
  legTicks: number;
  completedAtTick?: number;
  outcome?: 'success';
}

/** A moving marker (team/vehicle/boat/helicopter) animated along its fixed path. Ground kinds
 * (`team`/`vehicle`) pause while any road is blocked; `boat`/`helicopter` always keep moving. */
export interface LiveMover extends MovingAsset {
  progress: number;
  pos: LatLng;
  /** Where this mover is currently headed — the client draws a dashed line from `pos` to here, and a
   * short label. Helicopters cycle base -> worst-need village (landing zone) -> nearest relief camp
   * -> base; boats (flood/cyclone only) cycle the nearest at-risk village <-> nearest relief camp;
   * vehicles follow a real road's own geometry and halt in place for as long as that specific road
   * stays blocked, rather than every vehicle in the scenario freezing for any blockage anywhere. */
  destination?: LatLng;
  legLabel?: string;
  /** Minutes until `destination` at this mover's current speed — omitted while stalled or with no
   * destination yet. */
  etaMinutes?: number;
  /** Which stop in its base/LZ/camp cycle `destination` currently is (helicopters/boats only). */
  legIndex?: number;
  /** The specific road a vehicle mover is currently following (vehicles only). */
  roadId?: string;
  /** True only while a vehicle is halted at a blocked road — distinct from merely "between legs". */
  stalled?: boolean;
}

/** Every meaningful state transition the engine makes — the AAR replay / dedicated-tracking log. */
export interface SimulationEventRecord {
  tick: number;
  at: string;
  kind: string;
  entityType: string;
  entityId?: string;
  data: Record<string, unknown>;
}

export interface SimulationState {
  hazard: HazardMode;
  seed: string;
  tick: number;
  /** ISO timestamp, IST (UTC+5:30) wall-clock for the current tick. */
  at: string;
  /** Tick at which the hazard "began" (warning/main-shock/etc.) — time_to_first_rescue is measured from here. */
  onsetTick: number;

  villages: LiveVillage[];
  sensors: LiveSensor[];
  roads: LiveRoad[];
  infraPoints: LiveInfraPoint[];
  utilities: LiveUtility[];
  assets: LiveAsset[];
  stock: LiveStock[];
  ndrfTeams: LiveNdrfTeam[];
  hospitals: LiveHospital[];
  reliefCamps: LiveReliefCamp[];
  convoys: LiveConvoy[];
  sorties: LiveSortie[];
  requests: LiveRequest[];
  messages: LiveMessage[];
  emergencyCalls: LiveEmergencyCall[];
  /** Cumulative, monotonic count of every call ever received — `emergencyCalls` itself is a rolling,
   * retention-pruned window, so this is the only real "since scenario start" total. */
  emergencyCallsTotal: number;
  tasks: LiveTask[];
  cutoffVillages: LiveCutoffVillage[];
  lessons: LiveLesson[];
  training: LiveTraining[];
  movers: LiveMover[];
  alerts: AlertRecord[];
  alertSeq: number;
  /** How many consecutive ticks each still-unraised condition (by dedupeKey) has been continuously
   * true — a condition only actually becomes an alert once this reaches `ALERT_OPEN_DEBOUNCE_TICKS`
   * (simulation/alerts.ts), so a single-tick blip in a borderline reading never raises noise. Cleared
   * once an alert is actually raised (no longer needed) or once the condition stops being true. */
  pendingAlertStreaks: Record<string, number>;
  incidents: IncidentRecord[];
  incidentSeq: number;
  assistanceRequests: AssistanceRequest[];
  assistanceRequestSeq: number;
  routineMissions: LiveRoutineMission[];
  routineMissionSeq: number;
  /** Demo Mode (header toggle): while true, `approveAssistanceRequest`'s scripted rejection chance is
   * suppressed — approvals always succeed deterministically — so a presenter only sees a
   * Rejected/Unavailable outcome when they deliberately trigger it via `forceAssistanceOutcome`
   * ("Show rejected-request path"), never as a surprise mid-demo. */
  demoMode: boolean;
  /** The tick the next "fresh wave" of activity fires (Warning → Impact → Peak response → Recovery →
   * Steady state, then a believable new pulse — a second rain band, a fresh aftershock, a new slide —
   * instead of the scenario sitting fully resolved forever). See `advanceFreshWave` in rules.ts. */
  nextWaveAtTick: number;
  /** Ticks between ambient feed events — set by the server engine from the playback speed so the feed
   * stays lively in REAL time (a tick is 10 real seconds at the default 0.1x). Unset = the default period. */
  ambientEveryTicks?: number;
  /** Real agency names from the baseline, carried onto state so request-generation (and anything
   * else that needs a plausible "who" without a server-only lookup) stays isomorphic. */
  agencyNames: string[];
  /** Exponential moving average of the inter-agency fulfilled-request ratio, updated once per tick
   * in `advanceRequests` — smooths `interagency_requests_fulfilled` so a single request flipping
   * fulfilled while few requests are open can't swing the KPI card between 0% and 100% tick to tick. */
  interagencyFulfilledEma: number;
  /** A rolling buffer of each Core tile's own raw numeric metric, sampled once per tick and trimmed
   * to just over an hour's worth of ticks — the only way to compare "now" against "1 hour of sim
   * time ago" (follow-up fix §4), since Core tiles are otherwise computed fresh from live state with
   * no memory of their own. See `coreTileMetricSnapshot`/`deriveCoreTiles` in `coreTiles.ts`. */
  coreTileHistory: { tick: number; values: Record<string, number> }[];

  /** Real per-district baseline rows (name/severity/center/population) — static, but kept on
   * live state (not re-fetched from the baseline elsewhere) so district-aware derivations stay
   * pure functions of `state`. */
  districts: District[];
  districtsTotal: number;
  /** Per-KPI warning/critical/target/polarity, static but carried on state (not server-only catalog
   * code) so the alert engine's "KPI crossed critical" rule works identically in static/browser mode. */
  kpiThresholds: Record<string, KpiThresholdInfo>;

  // Hazard-specific extras (undefined/empty when not applicable to `hazard`)
  structuresAssessed?: { total: number; assessed: number };
  aftershocks: Aftershock[];
  /** Seismic only: the small, frequent tremors between aftershocks (simulation/tremors.ts). Separate from
   * `aftershocks` so they never move the aftershock KPIs. */
  tremors?: Aftershock[];
  /** Landslide/seismic: true from the moment 72h rainfall crosses the slope-failure limit until it falls
   * back under 90% of it (simulation/rainfallThreshold.ts), so the event fires once per crossing. */
  rainThresholdCrossed?: boolean;
  riverLevel?: { current: number; dangerMark: number; laggedRain: number; surge: number };
  inundatedAreaKm2?: number;
  hospitalBeds?: { total: number; occupied: number };
  fuelStockHoursLeft?: number;
  /** Cyclone only: named ports and industrial sites along the coast, secured once sustained wind
   * crosses a real threshold. */
  ports?: LivePort[];
  /** Cyclone only: the registered fishing fleet, recalled to harbour as the warning window runs out. */
  fishingBoats?: { atSea: number; returned: number; totalRegistered: number };
  /** Landslide only: cumulative rainfall against the real alert threshold that actually drives slope
   * saturation and alert-zone severity elsewhere in this file. */
  rainfall?: { last24hMm: number; last72hMm: number; alertLevelMm: number };
  /** Landslide only: real, live alert zones (by district) — settlements/infrastructure "at risk" are
   * computed by real distance from these, never a fabricated count. */
  landslideAlerts?: LiveLandslideAlert[];
  /** Seismic only: the main shock's own real parameters — the fixture's epicentre/magnitude were
   * previously only narrative text; carried on state so a tile can read them like anything else. */
  mainShock?: { magnitude: number; depthKm: number; epicenter: LatLng };

  events: SimulationEventRecord[];
}

export interface AdvanceResult {
  state: SimulationState;
  events: SimulationEventRecord[];
}

export type { HazardMode, Severity };
