export type LatLng = [number, number];

export type Tone = 'accent' | 'info' | 'success' | 'warning' | 'danger' | 'neutral';
export type HazardMode = 'cyclone' | 'flood' | 'landslide' | 'seismic';
export type Severity = 'low' | 'medium' | 'high' | 'critical';
export type Rag = 'normal' | 'warning' | 'critical';

export type Role = 'admin' | 'commander' | 'agency_officer' | 'analyst' | 'viewer';

export interface District {
  name: string;
  center: LatLng;
  populationAffected: number;
  severity: Severity;
}

export interface Sensor {
  id: string;
  kind: 'rain' | 'river' | 'wind' | 'tide' | 'seismo' | 'tilt' | 'cctv' | 'drone';
  name: string;
  pos: LatLng;
  status: 'live' | 'offline';
  reading?: string;
  credit?: string;
  simulated?: boolean;
}

export interface SettlementPoint {
  id: string;
  name: string;
  pos: LatLng;
  kind: 'village' | 'town' | 'hospital' | 'shelter' | 'school-shelter';
  population?: number;
  occupancy?: number;
}

export interface InfraLink {
  id: string;
  kind: 'road' | 'bridge';
  name: string;
  path: LatLng[];
  status: 'open' | 'damaged' | 'blocked';
}

export interface InfraPoint {
  id: string;
  kind: 'port' | 'airstrip' | 'helipad' | 'jetty';
  name: string;
  pos: LatLng;
  status: 'open' | 'damaged' | 'blocked';
}

export interface UtilityStatus {
  district: string;
  power: number;
  telecom: number;
  water: number;
}

export interface MovingAsset {
  id: string;
  kind: 'team' | 'vehicle' | 'boat' | 'helicopter';
  name: string;
  path: LatLng[];
  pos?: LatLng;
  /** Where it's currently headed — the map draws a dashed line from `pos` to here. */
  destination?: LatLng;
  /** Short status label, e.g. "To landing zone" / "En route via NH-13" / "Halted — NH-13 blocked". */
  legLabel?: string;
  /** True only while a vehicle is halted at a blocked road. */
  stalled?: boolean;
  /** Minutes until `destination` at current speed — omitted while stalled or with no destination. */
  etaMinutes?: number;
}

export interface HazardFootprint {
  kind: HazardMode;
  track?: LatLng[];
  cone?: LatLng[];
  extent?: LatLng[][];
  zones?: { center: LatLng; radiusKm: number; label: string }[];
}

export interface AlertItem {
  id: string;
  severity: 'info' | 'warning' | 'danger';
  title: string;
  meaning: string;
  action: string;
  time: string;
  acknowledged?: boolean;
}

export interface TimelineEvent {
  hour: number;
  text: string;
  pos?: LatLng;
}

export interface IncidentReport {
  id: string;
  time: string;
  location: string;
  text: string;
}

// ---- KPI contract (shared by every KPI, card and drawer alike) ----

export type KpiModule = 'situational_awareness' | 'resources' | 'ndrf' | 'operations' | 'after_action';
export type KpiPolarity = 'higher_better' | 'lower_better' | 'neutral' | 'target_band';
/** Live is reserved for a real production feed — this PoC never sets it; every seeded KPI is 'simulated' or 'derived'. */
export type ProvenanceType = 'live' | 'periodic' | 'manual' | 'simulated' | 'derived';
export type VerificationStatusValue = 'verified' | 'unverified';
export type KpiDisplayTypeValue = 'chart' | 'table';
export type KpiStatusValue = 'on_track' | 'watch' | 'critical';
export type TrendDirection = 'up' | 'down' | 'flat';
export type AdvisoryConfidenceValue = 'low' | 'medium' | 'high';

export interface KpiTileDef {
  id: string;
  module: KpiModule;
  label: string;
  description: string;
  value: number;
  unit?: string;
  target?: number;
  tone: Tone;
  footText: string;
  goodUp: boolean;
  fmt: 'count' | 'pct' | 'full';
  status: KpiStatusValue;
  statusReason: string;
  trendDirection: TrendDirection;
  trendPct: number;
  provenance: ProvenanceType;
  displayType: KpiDisplayTypeValue;
  insightKind?: string;
  polarity: KpiPolarity;
  thresholdWarning?: number;
  thresholdCritical?: number;
  comparisonPeriodLabel: string;
  /** Same two columns the drawer's provenanceBlock already shows (brief Phase 6: ⓘ popover on every
   * KPI tile must agree with the drawer and the Sources page) — cheap to add here since the row that
   * builds this tile already has them loaded. */
  sourceEntity: string;
  sourceDocument: string;
}

// ---- Alert engine (rule-generated, stateful, lives on SimulationState — see simulation/alerts.ts) ----

export type AlertSeverityValue = 'info' | 'medium' | 'high' | 'critical';
export type AlertStatusValue = 'new' | 'acknowledged' | 'assigned' | 'resolved';

export interface AlertHistoryEntry {
  at: string;
  tick: number;
  kind: 'raised' | 'updated' | 'acknowledged' | 'assigned' | 'escalated' | 'resolved' | 'snoozed' | 'task_created';
  note?: string;
}

export interface AlertEntityRef {
  kind: 'team' | 'route' | 'camp' | 'convoy' | 'sensor' | 'asset' | 'village';
  id: string;
  label: string;
}

/** One rule-generated alert — real, stateful (not re-derived from scratch each tick, see advanceAlerts). */
export interface AlertRecord {
  id: string;
  dedupeKey: string;
  rule: string;
  severity: AlertSeverityValue;
  status: AlertStatusValue;
  module: KpiModule;
  hazard: HazardMode;
  title: string;
  summary: string;
  place?: string;
  pos?: LatLng;
  kpiKeys: string[];
  entityRefs: AlertEntityRef[];
  peopleAffected?: number;
  assetsAffected?: number;
  raisedAtTick: number;
  raisedAt: string;
  lastSeenTick: number;
  clearStreak: number;
  resolvedAtTick?: number;
  resolvedAt?: string;
  acknowledgedBy?: string;
  assignedAgency?: string;
  snoozedUntilTick?: number;
  snoozedAtSeverity?: AlertSeverityValue;
  history: AlertHistoryEntry[];
}

/** The static (per-KPI) threshold info the alert engine needs to evaluate "crossed critical" purely
 * from `SimulationState`, without reaching into server-only catalog/DB code (brief: isomorphic). */
export interface KpiThresholdInfo {
  warning: number;
  critical: number;
  target?: number;
  polarity: KpiPolarity;
  module: KpiModule;
  label: string;
  unit?: string;
}

// ---- Incidents (one shared record per real-world incident, live on SimulationState — see
// simulation/incidents.ts). Distinct from the older, simple `IncidentReport` feed above: this is the
// rich, cross-module entity — one ID (e.g. INC-FLD-0001) used by Command Overview, Tri-Services
// Operations, NDRF, Resources and After-Action alike, created/updated by the engine itself. ----

export type IncidentCountKey = 'affected' | 'stranded' | 'rescued' | 'evacuated' | 'requiringMedical' | 'assisted';

/** Always derived fresh from the same village/camp state the KPIs read — never a second, independently
 * mutable ledger — so an incident card can never disagree with a KPI or another module. */
export interface IncidentCounts {
  affected: number;
  stranded: number;
  rescued: number;
  evacuated: number;
  requiringMedical: number;
  assisted: number;
}

export interface IncidentVillageLink {
  id: string;
  name: string;
  cutOff: boolean;
  etaHrs: number;
  population: number;
}

export interface IncidentRoadLink {
  id: string;
  name: string;
  kind: 'road' | 'bridge';
  status: 'open' | 'damaged' | 'blocked';
}

export interface IncidentNearbyHospital {
  id: string;
  name: string;
  pos: LatLng;
  distanceKm: number;
}

export interface IncidentNearbyCamp {
  id: string;
  name: string;
  pos: LatLng;
  distanceKm: number;
  capacity: number;
  occupancy: number;
}

export interface IncidentNearbyResource {
  id: string;
  name: string;
  category: string;
  status: 'Available' | 'Deployed' | 'En-route' | 'Under repair';
  distanceKm: number;
}

export type EmergencyCallType = 'rescue' | 'medical' | 'food_water' | 'shelter';

/** A single real emergency/SOS call record — the wire mirror of `simulation/types.ts`'s
 * `LiveEmergencyCall`, with no `assignedAgency` field: the engine does not route individual calls to
 * a specific agency (only the incidents/requests they may later become do), so the call log shows
 * status only and never invents a per-call assignment. */
export interface EmergencyCallRecord {
  id: string;
  area: string;
  type: EmergencyCallType;
  pos: LatLng;
  receivedAtTick: number;
  answered: boolean;
  answeredAtTick?: number;
}

/** A single shared incident record. Created and updated by the simulation engine from its own
 * scenario timeline and rules (a blocked bridge cutting off villages, a collapsed structure after a
 * shock, a stranded-people report in a flood, …) — never hand-entered, never duplicated per module. */
export interface IncidentRecord {
  id: string;
  hazard: HazardMode;
  /** Scenario-configurable incident type key (e.g. 'stranded_people', 'structure_collapse') — see
   * the per-hazard template tables in simulation/incidents.ts. */
  type: string;
  typeLabel: string;
  location: { pos: LatLng; placeName: string };
  severity: Severity;
  reportedAtTick: number;
  /** ISO timestamp, IST — same simulated-time convention as every other entity on state. */
  reportedAt: string;
  reportingAgency: string;
  verificationStatus: VerificationStatusValue;
  status: 'open' | 'closed';
  closedAtTick?: number;
  counts: IncidentCounts;
  villages: IncidentVillageLink[];
  roads: IncidentRoadLink[];
  isolatedVillageCount: number;
  blockedLinkCount: number;
  hospitals: IncidentNearbyHospital[];
  camps: IncidentNearbyCamp[];
  resources: IncidentNearbyResource[];
}

// ---- Assistance requests (raised against an incident, live on SimulationState — see
// simulation/assistance.ts). A request's own stepper status is the single source of truth for the
// tracker UI, the map mission marker, the NDRF/Resources status changes and the After-Action record —
// nothing else keeps a second copy. ----

export type AssistanceRequestStatus = 'requested' | 'approved' | 'mobilising' | 'deployed' | 'completed' | 'rejected' | 'unavailable';

/** One candidate resource in the request's route comparison — real distance/mobilisation/travel
 * numbers computed from the same assets/NDRF teams the Resources & NDRF modules already show, never
 * invented. */
export interface AssistanceRouteOption {
  resourceId: string;
  resourceName: string;
  resourceKind: 'asset' | 'ndrf_team';
  agency: string;
  distanceKm: number;
  mobilisationHrs: number;
  travelHrs: number;
  etaHrs: number;
  available: boolean;
}

export interface AssistanceRequestHistoryEntry {
  at: string;
  tick: number;
  status: AssistanceRequestStatus;
  note?: string;
}

/** An AI-assisted response plan. `pending` = waiting for a Commander/Admin to authorise the mode;
 * `authorised` = mode authorised, waiting for the owning agency's officer to accept the tasking;
 * `approved` = accepted and executing. The plan only starts executing once its status is `approved`; `expired` is derived on read for a request
 * nobody answered in time. */
export type ResponsePlanStatus = 'pending' | 'authorised' | 'approved' | 'rejected' | 'expired';
export interface ResponsePlanActor { id: string; name: string; role: Role; agency?: string | null }
export interface ResponsePlanApproval {
  id: string;
  hazard: HazardMode;
  routeId: string;
  routeLabel: string;
  routeVia: string;
  etaH: number;
  trigger: string;
  agencies: string[];
  requestedBy: ResponsePlanActor;
  requestedAt: string;
  status: ResponsePlanStatus;
  /** True when the Commander/Admin who authorised the mode is also the one who proposed it. */
  selfAuthorised?: boolean;
  /** The agency whose asset flies/sails/drives the chosen mode — its officer must accept the tasking before the plan runs. */
  ownerAgency?: string;
  acceptedBy?: ResponsePlanActor;
  acceptedAt?: string;
  /** Set when the authority switched the mode — the mode that was originally proposed. */
  proposedRouteLabel?: string;
  decidedBy?: ResponsePlanActor;
  decidedAt?: string;
  note?: string;
}

export interface AssistanceRequest {
  id: string;
  incidentId: string;
  hazard: HazardMode;
  assistanceType: string;
  assistanceTypeLabel: string;
  reason: string;
  priority: AlertSeverityValue;
  requestingAgency: string;
  requestedByRole: string;
  status: AssistanceRequestStatus;
  routeOptions: AssistanceRouteOption[];
  chosenOptionIndex?: number;
  assignedResourceId?: string;
  assignedResourceKind?: 'asset' | 'ndrf_team';
  moverId?: string;
  linkedTaskId?: string;
  /** The request this one was raised to replace, after the previous one was Rejected/Unavailable — a
   * new request object, never a retry of the same one, so the full comparison history stays visible. */
  supersedesRequestId?: string;
  slaHours: number;
  slaTicks: number;
  requestedAtTick: number;
  requestedAt: string;
  approvedAtTick?: number;
  mobilisingAtTick?: number;
  deployedAtTick?: number;
  completedAtTick?: number;
  outcome?: 'success' | 'failed';
  history: AssistanceRequestHistoryEntry[];
}

export interface Asset {
  id: string;
  name: string;
  category: string;
  status: 'Available' | 'Deployed' | 'En-route' | 'Under repair';
  pos: LatLng;
  owner: string;
  custodian: string;
  requestableBy: string;
  qty?: number;
  /** Set only while this asset is on a real assistance mission with a tracked live position (see
   * simulation/assistance.ts) — looks up the matching entry in `movingAssets`/`useLivePositions`.
   * Undefined whenever `status === 'Available'`, so a moving/dispatched asset is never mistaken for one. */
  moverId?: string;
}

export interface StockItem {
  id: string;
  name: string;
  pct: number;
  hoursLeft: number;
  tone: Tone;
}

export interface NdrfTeam {
  id: string;
  battalion: string;
  pos: LatLng;
  responseHrs: number;
  strength: number;
  specialisation: string;
  equipment: string[];
  task: string;
  status: 'Assigned' | 'En-route' | 'On-site' | 'Completed';
  rescues: number;
  /** The incident this team is currently tasked against (unset while on standby/'Assigned'). */
  assignedIncidentId?: string;
  /** Hours to reach that incident, from the route comparison that tasked it. */
  etaHours?: number;
}

export interface AgencyRow {
  name: string;
  role: string;
  tasks: string;
  liaison: string;
}

export interface CommsChannel {
  id: string;
  name: string;
  fallback: 'VHF' | 'Satellite' | 'HAM' | 'Mobile';
  priority: 'Routine' | 'Priority' | 'Flash';
}

export interface CommsMessage {
  id: string;
  channelId: string;
  time: string;
  from: string;
  text: string;
  ack: boolean;
}

export interface SupplyRoute {
  id: string;
  name: string;
  path: LatLng[];
  status: 'open' | 'blocked';
  alternatePath?: LatLng[];
}

export interface StagingArea {
  id: string;
  name: string;
  kind: 'staging' | 'camp' | 'distribution' | 'helipad' | 'jetty';
  pos: LatLng;
}

export interface Convoy {
  id: string;
  origin: string;
  destination: string;
  eta: string;
  load: string;
  pos: LatLng;
  /** These are always actually present on a serialized convoy (the engine only ever produces
   * `LiveConvoy`, never a bare `Convoy`) — added here so client code can read them without a cast. */
  delivered?: boolean;
  progress?: number;
  quantity?: number;
  delayed?: boolean;
  stockId?: string;
}

export interface CutoffVillage {
  id: string;
  name: string;
  pos: LatLng;
  people: number;
  access: 'road' | 'boat' | 'air';
  etaHrs: number;
}

export interface ReliefDistrictProgress {
  district: string;
  familiesIdentified: number;
  familiesReached: number;
  gapSeverity: Severity;
}

export interface TempoItem {
  phase: 'Search & Rescue' | 'Relief' | 'Restoration' | 'Recovery';
  startHr: number;
  endHr: number;
  tone: Tone;
}

export interface GapItem {
  id: string;
  title: string;
  location: string;
  pos: LatLng;
  impact: string;
  rootCause: string;
  severity: Severity;
}

export interface TrainingItem {
  gapId: string;
  recommendation: string;
  kind: string;
}

export interface ReadinessCell {
  district: string;
  agency: string;
  rag: Rag;
}

export interface OutcomeKpi {
  id: string;
  label: string;
  value: number;
  unit?: string;
  tone: Tone;
  fmt: 'count' | 'pct' | 'full';
}

export interface ScenarioData {
  hazard: HazardMode;
  title: string;
  region: string;
  narrative: string;
  lessonsLearned: string;
  districts: District[];
  center: LatLng;
  zoom: number;
  footprint: HazardFootprint;
  sensors: Sensor[];
  settlements: SettlementPoint[];
  roads: InfraLink[];
  infraPoints: InfraPoint[];
  utilities: UtilityStatus[];
  movingAssets: MovingAsset[];
  alerts: AlertItem[];
  /** The live, rule-generated alert engine's current records — see simulation/alerts.ts. Supersedes
   * `alerts` above (kept only because nothing else references it) for the Attention Required banner,
   * the notification bell and the alert drill-down panel. Optional only because hand-authored
   * fixtures (the one-time seed baseline) never set it — the live engine always does. */
  liveAlerts?: AlertRecord[];
  /** The live incident-entity engine's current records (simulation/incidents.ts) and their assistance
   * requests (simulation/assistance.ts). Carried in the REST payload too — not just over WS — so a
   * page refresh renders the Incident/Assistance panels from this snapshot immediately instead of
   * sitting empty until the next WS tick/snapshot message arrives. Optional for the same reason as
   * `liveAlerts`: the hand-authored seed baseline never sets them. */
  liveIncidents?: IncidentRecord[];
  assistanceRequests?: AssistanceRequest[];
  /** Individual emergency-call records (Fix Round F item 3) — the single real source every consumer
   * (core tile, drilldown, map layer, Incidents call log, Area Brief) must read from, instead of each
   * computing its own partial aggregate. `emergencyCalls` is a rolling, retention-pruned window (see
   * `simulation/rules.ts`'s `advanceEmergencyCalls`); `emergencyCallsTotal` is the true monotonic
   * "since scenario start" count, intentionally a different, larger number — labelled as such
   * everywhere it's shown, never silently conflated with the tracked-window length. Optional for the
   * same reason as `liveIncidents`: the hand-authored seed baseline never sets it. */
  emergencyCalls?: EmergencyCallRecord[];
  emergencyCallsTotal?: number;
  kpiThresholds?: Record<string, KpiThresholdInfo>;
  timeline: TimelineEvent[];
  incidents: IncidentReport[];
  kpis: KpiTileDef[];

  assets: Asset[];
  stock: StockItem[];

  ndrfTeams: NdrfTeam[];
  agencies: AgencyRow[];

  commsChannels: CommsChannel[];
  commsMessages: CommsMessage[];
  supplyRoutes: SupplyRoute[];
  stagingAreas: StagingArea[];
  convoys: Convoy[];
  cutoffVillages: CutoffVillage[];
  reliefProgress: ReliefDistrictProgress[];
  tempo: TempoItem[];

  outcomeKpis: OutcomeKpi[];
  execCharts: {
    responseTimeByDistrict: { label: string; value: number }[];
    rescuesPerHour: { label: string; value: number }[];
    evacuationProgress: { label: string; value: number }[];
    suppliesDeliveredVsPlanned: { label: string; delivered: number; planned: number }[];
    agencyWorkload: { label: string; value: number }[];
  };
  gaps: GapItem[];
  training: TrainingItem[];
  readiness: ReadinessCell[];
  trainingCalendar: { month: string; activity: string }[];
  differentlyNextTime: string[];
}

// ---- KPI drawer contract (src/components/kpi) ----

export type Horizon = '12H' | '24H' | '7D' | '30D' | '90D' | '180D' | '1Y';

export interface KpiSeriesPoint {
  t: string; // horizon-relative label, e.g. "T-12h" / "T+3d"
  actual?: number;
  previous?: number;
  forecast?: number;
  bandLow?: number;
  bandHigh?: number;
  /** Notable simulation-event kinds (landfall, breach, road blocked, aftershock…) that landed
   * nearest this point in time — rendered as a marker on the chart. */
  events?: string[];
}

export interface KpiBreakdownRow {
  label: string;
  value: number;
}

export interface KpiAdvisory {
  id: string;
  text: string;
  applied: boolean;
}

export interface KpiProvenanceBlock {
  sourceEntity: string;
  sourceDocument: string;
  provenance: ProvenanceType;
  verification: VerificationStatusValue;
  derivedFrom?: string[];
  reportingArea: string;
  /** Always the same fixed exercise-dataset notice — this platform has no externally-licensed feed,
   * so there is nothing per-KPI to vary here; shown anyway so the drill-down answers the question
   * rather than omitting it. */
  licence: string;
  /** ISO timestamp; the client formats it in IST per the contract. */
  lastUpdatedAt: string;
}

/** The full mandatory KPI contract (brief §1), as returned by GET /kpis/:id for the drawer. */
export interface KpiInsight {
  id: string;
  module: KpiModule;
  label: string;
  description: string;
  unit?: string;
  value: number;
  target?: number;
  tone: Tone;
  fmt: 'count' | 'pct' | 'full';
  status: KpiStatusValue;
  statusReason: string;
  trendDirection: TrendDirection;
  trendPct: number;
  previousValue: number;
  comparisonPeriodLabel: string;
  provenanceBlock: KpiProvenanceBlock;
  polarity: KpiPolarity;
  thresholdWarning?: number;
  thresholdCritical?: number;
  contextualExplanation: string;
  drillDownTarget?: string;
  displayType: KpiDisplayTypeValue;
  insightKind?: string;
  // Chart-only (displayType === 'chart'):
  series: KpiSeriesPoint[];
  forecastValue: number;
  forecastRangePct: number;
  vsPreviousPct: number;
  breakdown: KpiBreakdownRow[];
  breakdownDimensionLabel: string;
  districts: string[];
  advisory: KpiAdvisory;
  definition: string;
}

// ---- Operational insights (table KPIs) ----

export interface OperationalInsightRow {
  id: string;
  kind: string;
  title: string;
  district?: string;
  status: string;
  severity?: Severity;
  reportingAgency: string;
  lastUpdatedAt: string;
  pos?: LatLng;
  fields: Record<string, string | number>;
}

export interface OperationalInsightTable {
  kind: string;
  columns: string[];
  rows: OperationalInsightRow[];
}

// ---- Sources panel ----

export type LinkFailureReason = 'blocked' | 'dns' | 'timeout' | 'tls' | 'http_error' | 'network';

export interface SourceEntry {
  id: string;
  name: string;
  provides: string;
  provenance: ProvenanceType;
  licence: string;
  externalUrl?: string;
  verified: boolean;
  /** From the most recent `npm run check:links` run (`server/seed/linkCheckStatus.json`) — `undefined`
   * if that `externalUrl` has never been checked. The Sources screen only ever renders a clickable
   * link when this is `true`, so a user is never sent to a page that's known to error. */
  linkOk?: boolean;
  linkCheckedAt?: string;
  linkFailureReason?: LinkFailureReason;
  /** Set when `server/seed/linkManualOverrides.json` has an entry for this URL — a human has opened
   * and confirmed it themselves, typically because the automated checker can't reach it from its own
   * network. Always implies `linkOk: true`. */
  linkVerifiedManually?: boolean;
  linkManualVerifiedAt?: string;
  linkManualNote?: string;
}

// ---- Structured AI advisory (brief §6) ----

export interface AdvisoryAction {
  text: string;
  ownerAgency: string;
  etaHours: number;
}

export interface AdvisoryDetail {
  id: string;
  module?: KpiModule;
  kpiId?: string;
  label: string; // always "Rule-based advisory" in this build
  whatIsHappening: string;
  whyItMatters: string;
  actions: AdvisoryAction[];
  expectedEffect: string;
  confidence: AdvisoryConfidenceValue;
  severity: Severity;
  applied: boolean;
  appliedResultType?: string;
  appliedResultId?: string;
}

// ---- Auth ----

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  agencyId: string | null;
  agencyName: string | null;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
}

// ---- Advisories (server-computed) ----

export interface AdvisorySummary {
  gapCount: number;
  criticalDistrictCount: number;
  topGaps: { id: string; title: string; location: string; severity: Severity }[];
}

// ---- Exports ----

export type ExportFormat = 'PDF' | 'EXCEL' | 'CSV' | 'PNG';

export interface DocSectionSpec {
  type: 'kpis' | 'chart' | 'table' | 'ai' | 'text' | 'kv';
  title: string;
  sheetOnly?: boolean;
  include?: boolean;
  data?: unknown;
}

export interface DocSpec {
  title: string;
  subtitle?: string;
  filters?: string;
  sections: DocSectionSpec[];
}
