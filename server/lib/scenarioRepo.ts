import { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { latLngSelect, rowToLatLng } from './geo.js';
import { computeKpiStatus, trendDirection, trendPct as computeTrendPct } from '../modules/kpis/kpiStatus.js';
import { getEngine } from '../simulation/engine.js';
import {
  sensorsToWire, roadsToWire, infraPointsToWire, assetsToWire, stockToWire, ndrfTeamsToWire,
  convoysToWire, cutoffVillagesToWire, settlementsToWire, moversToWire, emergencyCallsToWire,
} from '../simulation/mappers.js';
import { deriveReliefProgress, deriveKpis, deriveAgencyWorkload, PHASE_TICKS, DEFAULT_BOOT_PHASE } from '@simulation';
import type {
  ScenarioData, HazardMode, District, Sensor, SettlementPoint, InfraLink, InfraPoint,
  UtilityStatus, MovingAsset, HazardFootprint, AlertItem, TimelineEvent, IncidentReport,
  KpiTileDef, Asset, StockItem, NdrfTeam, AgencyRow, CommsChannel, CommsMessage, SupplyRoute,
  StagingArea, Convoy, CutoffVillage, ReliefDistrictProgress, TempoItem, GapItem, TrainingItem,
  ReadinessCell, OutcomeKpi, KpiPolarity, KpiModule, KpiThresholdInfo,
} from '@shared';
import type { ScenarioBaseline, SimulationState } from '@simulation';
import type { KpiModuleKey } from '@prisma/client';

const hazardToDb: Record<HazardMode, string> = { cyclone: 'CYCLONE', flood: 'FLOOD', landslide: 'LANDSLIDE', seismic: 'SEISMIC' };
const hazardFromDb: Record<string, HazardMode> = { CYCLONE: 'cyclone', FLOOD: 'flood', LANDSLIDE: 'landslide', SEISMIC: 'seismic' };
const severityFromDb: Record<string, District['severity']> = { LOW: 'low', MEDIUM: 'medium', HIGH: 'high', CRITICAL: 'critical' };
const toneFromDb: Record<string, Asset extends never ? never : string> = { ACCENT: 'accent', INFO: 'info', SUCCESS: 'success', WARNING: 'warning', DANGER: 'danger', NEUTRAL: 'neutral' };
const fmtFromDb: Record<string, KpiTileDef['fmt']> = { COUNT: 'count', PCT: 'pct', FULL: 'full' };
const settlementKindFromDb: Record<string, SettlementPoint['kind']> = { VILLAGE: 'village', TOWN: 'town', HOSPITAL: 'hospital', SHELTER: 'shelter', SCHOOL_SHELTER: 'school-shelter' };
const infraKindFromDb: Record<string, string> = { ROAD: 'road', BRIDGE: 'bridge', PORT: 'port', AIRSTRIP: 'airstrip', HELIPAD: 'helipad', JETTY: 'jetty' };
const infraStatusFromDb: Record<string, InfraLink['status']> = { OPEN: 'open', DAMAGED: 'damaged', BLOCKED: 'blocked' };
const movingKindFromDb: Record<string, MovingAsset['kind']> = { TEAM: 'team', VEHICLE: 'vehicle', BOAT: 'boat', HELICOPTER: 'helicopter' };
const alertSeverityFromDb: Record<string, AlertItem['severity']> = { INFO: 'info', WARNING: 'warning', DANGER: 'danger' };
const assetStatusFromDb: Record<string, Asset['status']> = { AVAILABLE: 'Available', DEPLOYED: 'Deployed', EN_ROUTE: 'En-route', UNDER_REPAIR: 'Under repair' };
const teamStatusFromDb: Record<string, NdrfTeam['status']> = { ASSIGNED: 'Assigned', EN_ROUTE: 'En-route', ON_SITE: 'On-site', COMPLETED: 'Completed' };
const commsFallbackFromDb: Record<string, CommsChannel['fallback']> = { VHF: 'VHF', SATELLITE: 'Satellite', HAM: 'HAM', MOBILE: 'Mobile' };
const commsPriorityFromDb: Record<string, CommsChannel['priority']> = { ROUTINE: 'Routine', PRIORITY: 'Priority', FLASH: 'Flash' };
const cutoffAccessFromDb: Record<string, CutoffVillage['access']> = { ROAD: 'road', BOAT: 'boat', AIR: 'air' };
const tempoPhaseFromDb: Record<string, TempoItem['phase']> = { SEARCH_RESCUE: 'Search & Rescue', RELIEF: 'Relief', RESTORATION: 'Restoration', RECOVERY: 'Recovery' };
const ragFromDb: Record<string, ReadinessCell['rag']> = { NORMAL: 'normal', WARNING: 'warning', CRITICAL: 'critical' };

// Same fixed epoch + 1 tick = 1 simulated second as `simulation/rules.ts`'s own `istAt` — duplicated
// locally (this codebase's convention for a tiny shared constant over a cross-package import).
const SIM_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0);
const TICKS_PER_SIMULATED_HOUR = 400 / 72;
function istAtLocal(tick: number): string {
  return new Date(SIM_EPOCH_MS + tick * 1000 + 5.5 * 3600 * 1000).toISOString().replace('Z', '+05:30');
}

/**
 * Comms messages, reanchored to the LIVE engine's current tick every time this is called (brief
 * follow-up §1/§2: "none may be later than the current sim time"). Seed-time messages were written
 * with `sentAt` computed from `DEFAULT_BOOT_PHASE`'s own reference tick (see `server/seed/run.ts`), so
 * `peakAt − m.sentAt` recovers each one's original "hours before Peak response" offset — reapplying
 * that same offset against *this* request's live tick means a seed message is never later than now
 * regardless of which phase the engine is currently at (jumped earlier, later, or restarted).
 * User-sent messages (`fromUserId` set) already carry a real, tick-accurate `sentAt` from the moment
 * they were posted (see `operationsRoutes`'s `/messages` POST) — only clamped here in case a restart
 * since then moved the live tick to something earlier than when it was sent.
 */
async function liveCommsMessages(scenarioId: string, hazard: HazardMode, state: SimulationState): Promise<CommsMessage[]> {
  const rows = await prisma.message.findMany({ where: { channel: { scenarioId } }, orderBy: { sentAt: 'asc' } });
  const peakAtMs = new Date(istAtLocal(PHASE_TICKS[hazard][DEFAULT_BOOT_PHASE])).getTime();
  const nowAtMs = new Date(state.at).getTime();
  return rows.map((m) => {
    if (m.fromUserId) {
      const sentAtMs = Math.min(m.sentAt.getTime(), nowAtMs);
      return { id: m.id, channelId: m.channelId, time: new Date(sentAtMs).toISOString(), from: m.fromLabel, text: m.text, ack: m.ack };
    }
    const hoursBeforePeak = (peakAtMs - m.sentAt.getTime()) / 3_600_000;
    // Clamped on both ends: a negative `hoursBeforePeak` (a not-yet-reseeded row still carrying the
    // fixture's old real-world placeholder date) must never push the result past the live tick.
    const tick = Math.min(state.tick, Math.max(0, state.tick - hoursBeforePeak * TICKS_PER_SIMULATED_HOUR));
    return { id: m.id, channelId: m.channelId, time: istAtLocal(tick), from: m.fromLabel, text: m.text, ack: m.ack };
  });
}

export async function resolveScenarioId(hazard: HazardMode): Promise<string | null> {
  const row = await prisma.scenario.findUnique({ where: { hazard: hazardToDb[hazard] as never }, select: { id: true } });
  return row?.id ?? null;
}

export async function getScenarioRegion(scenarioId: string): Promise<string> {
  const row = await prisma.scenario.findUnique({ where: { id: scenarioId }, select: { region: true } });
  return row?.region ?? '';
}

/**
 * KPI card summaries for one module — the full contract's card-level fields (brief §1), status
 * computed server-side. `value` is always the live engine's current number (`deriveKpis`), exactly
 * what the card's WebSocket feed uses — `KpiSnapshot` rows are consulted only for the *previous*
 * value (trend-vs-last-persisted), never for "now". This is what keeps the card, the drawer
 * (`kpiInsight.ts`, same rule) and the REST/export payloads that read this function in agreement.
 */
export async function loadModuleKpis(scenarioId: string, moduleDb: KpiModuleKey, hazard: HazardMode): Promise<KpiTileDef[]> {
  const defs = await prisma.scenarioKpi.findMany({ where: { scenarioId, module: moduleDb } });
  const engine = getEngine(hazard);
  const liveKpis = engine ? deriveKpis(engine.state) : null;
  const out: KpiTileDef[] = [];
  for (const k of defs) {
    const [previous] = await prisma.kpiSnapshot.findMany({ where: { kpiId: k.id }, orderBy: { recordedAt: 'desc' }, take: 1 });
    const value = liveKpis?.[k.key] ?? previous?.value ?? 0;
    const polarity = k.polarity.toLowerCase() as KpiPolarity;
    const { status, reason } = computeKpiStatus(k.label, value, k.unit ?? undefined, polarity, k.target, k.thresholdWarning, k.thresholdCritical);
    out.push({
      id: k.key, module: k.module.toLowerCase() as KpiTileDef['module'], label: k.label, description: k.description,
      value, unit: k.unit ?? undefined, target: k.target ?? undefined,
      tone: toneFromDb[k.tone] as KpiTileDef['tone'], footText: k.footText, goodUp: k.goodUp, fmt: fmtFromDb[k.fmt],
      status, statusReason: reason, trendDirection: trendDirection(value, previous?.value ?? value),
      trendPct: computeTrendPct(value, previous?.value ?? value), provenance: k.provenance.toLowerCase() as KpiTileDef['provenance'],
      displayType: k.displayType.toLowerCase() as KpiTileDef['displayType'], insightKind: k.insightKind ?? undefined,
      polarity, thresholdWarning: k.thresholdWarning ?? undefined, thresholdCritical: k.thresholdCritical ?? undefined,
      comparisonPeriodLabel: k.comparisonPeriodLabel,
      sourceEntity: k.sourceEntity, sourceDocument: k.sourceDocument,
    });
  }
  return out;
}

/**
 * Reads every entity straight from Postgres — the pre-engine implementation, kept as the ONE-TIME
 * baseline loader the simulation engine bootstraps from at startup (brief: "seeding sets the initial
 * state, not final numbers"). Not used per-request once an engine instance exists for a hazard —
 * `getScenarioData` below reads the live, in-memory state instead. Returning real Postgres UUIDs here
 * (rather than the fixture files' own, cross-hazard-colliding id strings) is what lets the engine's
 * in-memory entity ids match what mutation routes (asset approval, team task updates) already expect.
 */
export async function loadBaselineFromDb(hazard: HazardMode): Promise<{ scenarioId: string; baseline: ScenarioBaseline } | null> {
  const scenario = await prisma.scenario.findUnique({ where: { hazard: hazardToDb[hazard] as never } });
  if (!scenario) return null;
  const id = scenario.id;

  const [centerRow] = await prisma.$queryRaw<{ lat: number; lng: number }[]>(
    Prisma.sql`SELECT ${latLngSelect('center')} FROM "Scenario" WHERE id = ${id}`,
  );

  const districtRows = await prisma.$queryRaw<Array<{ name: string; populationAffected: number; severity: string; lat: number; lng: number }>>(
    Prisma.sql`SELECT name, "populationAffected", severity, ${latLngSelect('center')} FROM "District" WHERE "scenarioId" = ${id}`,
  );
  const districts: District[] = districtRows.map((r) => ({
    name: r.name, populationAffected: r.populationAffected, severity: severityFromDb[r.severity], center: rowToLatLng(r),
  }));

  const sensorRows = await prisma.$queryRaw<Array<{ id: string; kind: string; name: string; status: string; reading: string | null; lat: number; lng: number }>>(
    Prisma.sql`SELECT s.id, s.kind, s.name, s.status, lr.reading, ${latLngSelect('s.pos')}
      FROM "Sensor" s
      LEFT JOIN LATERAL (
        SELECT reading FROM "SensorReading" WHERE "sensorId" = s.id ORDER BY "recordedAt" DESC LIMIT 1
      ) lr ON true
      WHERE s."scenarioId" = ${id}`,
  );
  const sensors: Sensor[] = sensorRows.map((r) => ({
    id: r.id, kind: r.kind.toLowerCase() as Sensor['kind'], name: r.name, status: r.status.toLowerCase() as Sensor['status'],
    reading: r.reading ?? undefined, pos: rowToLatLng(r),
  }));

  const villageRows = await prisma.$queryRaw<Array<{ id: string; name: string; kind: string; population: number | null; occupancy: number | null; lat: number; lng: number }>>(
    Prisma.sql`SELECT id, name, kind, population, occupancy, ${latLngSelect('pos')} FROM "Village" WHERE "scenarioId" = ${id}`,
  );
  const settlements: SettlementPoint[] = villageRows.map((r) => ({
    id: r.id, name: r.name, kind: settlementKindFromDb[r.kind], population: r.population ?? undefined, occupancy: r.occupancy ?? undefined, pos: rowToLatLng(r),
  }));

  const infraRows = await prisma.$queryRaw<Array<{ id: string; kind: string; name: string; status: string; path: unknown; lat: number | null; lng: number | null }>>(
    Prisma.sql`SELECT id, kind, name, status, path, ${latLngSelect('pos')} FROM "Infrastructure" WHERE "scenarioId" = ${id}`,
  );
  const roads: InfraLink[] = [];
  const infraPoints: InfraPoint[] = [];
  for (const r of infraRows) {
    const kind = infraKindFromDb[r.kind];
    const status = infraStatusFromDb[r.status];
    if (kind === 'road' || kind === 'bridge') {
      roads.push({ id: r.id, kind, name: r.name, status, path: (r.path as [number, number][]) ?? [] });
    } else {
      infraPoints.push({ id: r.id, kind: kind as InfraPoint['kind'], name: r.name, status, pos: [Number(r.lat), Number(r.lng)] });
    }
  }

  const utilities: UtilityStatus[] = (await prisma.utilityStatus.findMany({ where: { scenarioId: id } }))
    .map((u) => ({ district: u.district, power: u.power, telecom: u.telecom, water: u.water }));

  const movingAssets: MovingAsset[] = (await prisma.movingAsset.findMany({ where: { scenarioId: id } }))
    .map((m) => ({ id: m.id, kind: movingKindFromDb[m.kind], name: m.name, path: m.path as [number, number][] }));

  const fp = await prisma.hazardFootprint.findUnique({ where: { scenarioId: id } });
  const footprint: HazardFootprint = fp
    ? { kind: hazardFromDb[fp.kind], track: fp.track as never, cone: fp.cone as never, extent: fp.extent as never, zones: fp.zones as never }
    : { kind: hazard };

  const alerts: AlertItem[] = (await prisma.alert.findMany({ where: { scenarioId: id }, orderBy: { time: 'asc' } }))
    .map((a) => ({ id: a.id, severity: alertSeverityFromDb[a.severity], title: a.title, meaning: a.meaning, action: a.action, time: a.time.toISOString(), acknowledged: a.acknowledged }));

  const timeline: TimelineEvent[] = (await prisma.timelineEvent.findMany({ where: { scenarioId: id }, orderBy: { hour: 'asc' } }))
    .map((t) => ({ hour: t.hour, text: t.text }));

  const incidents: IncidentReport[] = (await prisma.incident.findMany({ where: { scenarioId: id }, orderBy: { time: 'asc' } }))
    .map((i) => ({ id: i.id, time: i.time.toISOString(), location: i.location, text: i.text }));

  const assetRows = await prisma.$queryRaw<Array<{ id: string; name: string; category: string; status: string; custodian: string; requestableBy: string; qty: number | null; ownerName: string | null; lat: number; lng: number }>>(
    Prisma.sql`SELECT a.id, a.name, a.category, a.status, a.custodian, a."requestableBy", a.qty, ag.name as "ownerName", ${latLngSelect('a.pos')}
      FROM "Asset" a LEFT JOIN "Agency" ag ON ag.id = a."ownerAgencyId" WHERE a."scenarioId" = ${id}`,
  );
  const assets: Asset[] = assetRows.map((r) => ({
    id: r.id, name: r.name, category: r.category, status: assetStatusFromDb[r.status], owner: r.ownerName ?? 'Unassigned',
    custodian: r.custodian, requestableBy: r.requestableBy, qty: r.qty ?? undefined, pos: rowToLatLng(r),
  }));

  const stock: StockItem[] = (await prisma.stockLevel.findMany({ where: { scenarioId: id } }))
    .map((s) => ({ id: s.id, name: s.name, pct: s.pct, hoursLeft: s.hoursLeft, tone: toneFromDb[s.tone] as StockItem['tone'] }));

  const ndrfRows = await prisma.$queryRaw<Array<{ id: string; battalion: string; responseHrs: number; strength: number; specialisation: string; equipment: unknown; task: string; status: string; rescues: number; lat: number; lng: number }>>(
    Prisma.sql`SELECT id, battalion, "responseHrs", strength, specialisation, equipment, task, status, rescues, ${latLngSelect('pos')} FROM "NdrfTeam" WHERE "scenarioId" = ${id}`,
  );
  const ndrfTeams: NdrfTeam[] = ndrfRows.map((r) => ({
    id: r.id, battalion: r.battalion, responseHrs: r.responseHrs, strength: r.strength, specialisation: r.specialisation,
    equipment: r.equipment as string[], task: r.task, status: teamStatusFromDb[r.status], rescues: r.rescues, pos: rowToLatLng(r),
  }));

  const agencies: AgencyRow[] = (await prisma.agencyRow.findMany({ where: { scenarioId: id } }))
    .map((a) => ({ name: a.name, role: a.role, tasks: a.tasks, liaison: a.liaison }));

  const channels = await prisma.channel.findMany({ where: { scenarioId: id } });
  const commsChannels: CommsChannel[] = channels.map((c) => ({ id: c.id, name: c.name, fallback: commsFallbackFromDb[c.fallback], priority: commsPriorityFromDb[c.priority] }));
  const messages = await prisma.message.findMany({ where: { channel: { scenarioId: id } }, orderBy: { sentAt: 'asc' } });
  const commsMessages: CommsMessage[] = messages.map((m) => ({ id: m.id, channelId: m.channelId, time: m.sentAt.toISOString(), from: m.fromLabel, text: m.text, ack: m.ack }));

  const supplyRoutes: SupplyRoute[] = (await prisma.logisticsRoute.findMany({ where: { scenarioId: id } }))
    .map((r) => ({ id: r.id, name: r.name, path: r.path as [number, number][], status: r.status as 'open' | 'blocked', alternatePath: r.alternatePath as never }));

  const stagingRows = await prisma.$queryRaw<Array<{ id: string; name: string; kind: string; lat: number; lng: number }>>(
    Prisma.sql`SELECT id, name, kind, ${latLngSelect('pos')} FROM "StagingArea" WHERE "scenarioId" = ${id}`,
  );
  const stagingAreas: StagingArea[] = stagingRows.map((r) => ({ id: r.id, name: r.name, kind: r.kind as StagingArea['kind'], pos: rowToLatLng(r) }));

  const convoyRows = await prisma.$queryRaw<Array<{ id: string; origin: string; destination: string; eta: Date; load: string; lat: number; lng: number }>>(
    Prisma.sql`SELECT id, origin, destination, eta, load, ${latLngSelect('pos')} FROM "Convoy" WHERE "scenarioId" = ${id}`,
  );
  const convoys: Convoy[] = convoyRows.map((r) => ({ id: r.id, origin: r.origin, destination: r.destination, eta: r.eta.toISOString(), load: r.load, pos: rowToLatLng(r) }));

  const cutoffRows = await prisma.$queryRaw<Array<{ id: string; name: string; people: number; access: string; etaHrs: number; lat: number; lng: number }>>(
    Prisma.sql`SELECT id, name, people, access, "etaHrs", ${latLngSelect('pos')} FROM "CutoffVillage" WHERE "scenarioId" = ${id}`,
  );
  const cutoffVillages: CutoffVillage[] = cutoffRows.map((r) => ({ id: r.id, name: r.name, people: r.people, access: cutoffAccessFromDb[r.access], etaHrs: r.etaHrs, pos: rowToLatLng(r) }));

  const reliefProgress: ReliefDistrictProgress[] = (await prisma.reliefDistribution.findMany({ where: { scenarioId: id } }))
    .map((r) => ({ district: r.district, familiesIdentified: r.familiesIdentified, familiesReached: r.familiesReached, gapSeverity: severityFromDb[r.gapSeverity] }));

  const tempo: TempoItem[] = (await prisma.tempoItem.findMany({ where: { scenarioId: id } }))
    .map((t) => ({ phase: tempoPhaseFromDb[t.phase], startHr: t.startHr, endHr: t.endHr, tone: toneFromDb[t.tone] as TempoItem['tone'] }));

  const outcomeKpis: OutcomeKpi[] = (await prisma.outcomeKpi.findMany({ where: { scenarioId: id } }))
    .map((o) => ({ id: o.key, label: o.label, value: o.value, unit: o.unit ?? undefined, tone: toneFromDb[o.tone] as OutcomeKpi['tone'], fmt: fmtFromDb[o.fmt] }));

  const execChartRow = await prisma.execChart.findUnique({ where: { scenarioId: id } });
  const execCharts = (execChartRow?.data as ScenarioData['execCharts']) ?? {
    responseTimeByDistrict: [], rescuesPerHour: [], evacuationProgress: [], suppliesDeliveredVsPlanned: [], agencyWorkload: [],
  };

  const gapRows = await prisma.$queryRaw<Array<{ id: string; title: string; location: string; impact: string; rootCause: string; severity: string; lat: number; lng: number }>>(
    Prisma.sql`SELECT id, title, location, impact, "rootCause", severity, ${latLngSelect('pos')} FROM "Gap" WHERE "scenarioId" = ${id}`,
  );
  const gaps: GapItem[] = gapRows.map((r) => ({ id: r.id, title: r.title, location: r.location, impact: r.impact, rootCause: r.rootCause, severity: severityFromDb[r.severity], pos: rowToLatLng(r) }));

  const trainingRows = await prisma.trainingRecommendation.findMany({ where: { gap: { scenarioId: id } } });
  const training: TrainingItem[] = trainingRows.map((t) => ({ gapId: t.gapId, recommendation: t.recommendation, kind: t.kind }));

  const readiness: ReadinessCell[] = (await prisma.readinessScore.findMany({ where: { scenarioId: id } }))
    .map((r) => ({ district: r.district, agency: r.agency, rag: ragFromDb[r.rag] }));

  const trainingCalendar = (await prisma.trainingCalendarItem.findMany({ where: { scenarioId: id } }))
    .map((t) => ({ month: t.month, activity: t.activity }));

  const differentlyNextTime = (await prisma.differentlyNextTimeItem.findMany({ where: { scenarioId: id }, orderBy: { sortOrder: 'asc' } }))
    .map((t) => t.text);

  // Per-KPI warning/critical/target/polarity — the alert engine's "crossed critical" rule needs this
  // on `state` itself (isomorphic, no server-only catalog import), so it's read once here and carried
  // on the baseline exactly like `districts` is.
  const kpiRows = await prisma.scenarioKpi.findMany({ where: { scenarioId: id } });
  const kpiThresholds: Record<string, KpiThresholdInfo> = {};
  for (const k of kpiRows) {
    if (k.thresholdWarning === null || k.thresholdCritical === null) continue;
    kpiThresholds[k.key] = {
      warning: k.thresholdWarning, critical: k.thresholdCritical, target: k.target ?? undefined,
      polarity: k.polarity.toLowerCase() as KpiPolarity, module: k.module.toLowerCase() as KpiModule,
      label: k.label, unit: k.unit ?? undefined,
    };
  }

  const baseline: ScenarioBaseline = {
    hazard, title: scenario.title, region: scenario.region, narrative: scenario.narrative, lessonsLearned: scenario.lessonsLearned,
    districts, center: rowToLatLng(centerRow), zoom: scenario.zoom, footprint, sensors, settlements, roads, infraPoints, utilities,
    movingAssets, alerts, liveAlerts: [], kpiThresholds, timeline, incidents, assets, stock, ndrfTeams, agencies, commsChannels, commsMessages, supplyRoutes,
    stagingAreas, convoys, cutoffVillages, reliefProgress, tempo, outcomeKpis, execCharts, gaps, training, readiness, trainingCalendar,
    differentlyNextTime,
  };
  return { scenarioId: id, baseline };
}

/**
 * The live, per-request read — assembles `ScenarioData` from the simulation engine's in-memory state
 * (entities the engine owns) plus the static baseline (everything else: districts, footprint, timeline,
 * agencies, tempo, AAR content — unchanged since seeding, see `loadBaselineFromDb` above) and the
 * KPI cards (card value always live off the engine via `loadModuleKpis`, history/trend DB-backed).
 * Falls back to a fresh DB read if no engine instance exists yet for this hazard (e.g. engines disabled).
 */
/** `people_evacuated` is catalogued under the NDRF module, not Situational Awareness — the hazard
 * summary cards (follow-up fix §3) need it alongside the SITUATIONAL_AWARENESS set, so it's spliced
 * in here rather than requiring every caller to know to fetch a second module. */
async function withPeopleEvacuated(scenarioId: string, hazard: HazardMode, kpis: KpiTileDef[]): Promise<KpiTileDef[]> {
  const ndrfKpis = await loadModuleKpis(scenarioId, 'NDRF', hazard);
  const peopleEvacuated = ndrfKpis.find((k) => k.id === 'people_evacuated');
  return peopleEvacuated ? [...kpis, peopleEvacuated] : kpis;
}

export async function getScenarioData(hazard: HazardMode): Promise<ScenarioData | null> {
  const engine = getEngine(hazard);
  if (!engine) {
    const loaded = await loadBaselineFromDb(hazard);
    if (!loaded) return null;
    const kpis = await withPeopleEvacuated(loaded.scenarioId, hazard, await loadModuleKpis(loaded.scenarioId, 'SITUATIONAL_AWARENESS', hazard));
    return { ...loaded.baseline, kpis };
  }

  const { baseline, state } = engine;
  const kpis = await withPeopleEvacuated(engine.scenarioId, hazard, await loadModuleKpis(engine.scenarioId, 'SITUATIONAL_AWARENESS', hazard));
  const hospitalSettlements = baseline.settlements.filter((s) => s.kind === 'hospital');
  const commsMessages = await liveCommsMessages(engine.scenarioId, hazard, state);

  return {
    hazard, title: baseline.title, region: baseline.region, narrative: baseline.narrative, lessonsLearned: baseline.lessonsLearned,
    districts: baseline.districts, center: baseline.center, zoom: baseline.zoom, footprint: baseline.footprint,
    sensors: sensorsToWire(state), settlements: settlementsToWire(state, hospitalSettlements),
    roads: roadsToWire(state), infraPoints: infraPointsToWire(state), utilities: baseline.utilities,
    movingAssets: moversToWire(state), alerts: baseline.alerts, liveAlerts: state.alerts, kpiThresholds: state.kpiThresholds,
    timeline: baseline.timeline, incidents: baseline.incidents,
    // Cap liveIncidents to open only (resolved ones are historical — keep the map uncluttered for demos).
    liveIncidents: state.incidents.filter((i) => i.status === 'open').slice(0, 5),
    assistanceRequests: state.assistanceRequests,
    // Cap the rolling emergency-call window to 15 most recent so the layer toggle and collapsed
    // section both show a legible count instead of 90+ accumulated calls.
    emergencyCalls: emergencyCallsToWire(state).slice(-15), emergencyCallsTotal: state.emergencyCallsTotal,
    kpis, assets: assetsToWire(state), stock: stockToWire(state), ndrfTeams: ndrfTeamsToWire(state), agencies: baseline.agencies,
    commsChannels: baseline.commsChannels, commsMessages, supplyRoutes: baseline.supplyRoutes,
    stagingAreas: baseline.stagingAreas, convoys: convoysToWire(state), cutoffVillages: cutoffVillagesToWire(state),
    reliefProgress: deriveReliefProgress(state), tempo: baseline.tempo, outcomeKpis: baseline.outcomeKpis,
    execCharts: { ...baseline.execCharts, agencyWorkload: deriveAgencyWorkload(state) },
    gaps: baseline.gaps, training: baseline.training, readiness: baseline.readiness, trainingCalendar: baseline.trainingCalendar,
    differentlyNextTime: baseline.differentlyNextTime,
  };
}
