import type {
  LatLng, HazardMode, Severity, ScenarioData, Sensor, InfraLink, InfraPoint, UtilityStatus,
  Asset, StockItem, NdrfTeam, CommsMessage, Convoy, CutoffVillage,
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
  missing: number;
  warned: boolean;
  reliefDelivered: boolean;
  cutOff: boolean;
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
}

export interface LiveSortie {
  id: string;
  kind: 'helicopter' | 'boat' | 'vehicle';
  planned: number;
  completed: number;
}

export interface LiveRequest {
  id: string;
  agency: string;
  createdAtTick: number;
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

export interface Aftershock {
  tick: number;
  magnitude: number;
}

export interface LiveLesson {
  id: string;
  closed: boolean;
}

export interface LiveTraining {
  id: string;
  planned: boolean;
  completed: boolean;
}

export type LiveCutoffVillage = CutoffVillage;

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
  reliefCamps: LiveReliefCamp[];
  convoys: LiveConvoy[];
  sorties: LiveSortie[];
  requests: LiveRequest[];
  messages: LiveMessage[];
  tasks: LiveTask[];
  cutoffVillages: LiveCutoffVillage[];
  lessons: LiveLesson[];
  training: LiveTraining[];

  districtsTotal: number;
  severityIndex: number; // 0-1, carried from the baseline's average district severity

  // Hazard-specific extras (undefined/empty when not applicable to `hazard`)
  structuresAssessed?: { total: number; assessed: number };
  aftershocks: Aftershock[];
  riverLevel?: { current: number; dangerMark: number };
  inundatedAreaKm2?: number;
  hospitalBeds?: { total: number; occupied: number };
  fuelStockHoursLeft?: number;

  events: SimulationEventRecord[];
}

export interface AdvanceResult {
  state: SimulationState;
  events: SimulationEventRecord[];
}

export type { HazardMode, Severity };
