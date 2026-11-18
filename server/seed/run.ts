import { db } from '../db.js';
import { ROLE_DEFS, DEMO_USERS } from './users.js';
import { hashPassword } from '../plugins/auth.js';
import { fixtures } from './fixtures/index.js';
import { calibrateKpis } from './calibrate.js';
import * as M from './lib/mappers.js';
import { KPI_CATALOG } from './kpiCatalog.js';
import { kpiValuesFor } from './kpiValues.js';
import { PHASE_TICKS, DEFAULT_BOOT_PHASE } from '@simulation';
import { buildOperationalInsights } from './operationalInsights.js';
import { GLOBAL_SOURCES, HAZARD_SOURCES } from './sources.js';
import { validateKpiContract } from '../modules/kpis/validateKpiContract.js';
import type { HazardMode, ScenarioData } from '@shared';

// Same fixed epoch + 1 tick = 1 simulated second as `simulation/rules.ts`'s own `istAt` (this
// codebase's convention — a tiny shared constant duplicated locally rather than imported).
const SIM_EPOCH_MS = Date.UTC(2026, 0, 1, 0, 0, 0);
function istAt(tick: number): string {
  return new Date(SIM_EPOCH_MS + tick * 1000 + 5.5 * 3600 * 1000).toISOString().replace('Z', '+05:30');
}
/** Comms messages are spaced this many ticks apart, ending this many ticks before the Peak response
 * reference tick — real, sim-clock-anchored timestamps instead of the fixture's placeholder
 * real-world dates (brief follow-up §1: a message must never read later than the current sim time;
 * `scenarioRepo.ts`'s `liveCommsMessages` reanchors these same offsets to whatever tick the engine is
 * actually at, including after a restart or a jump to an earlier phase). */
const COMMS_MESSAGE_SPACING_TICKS = 20;
const COMMS_MESSAGE_LAST_BUFFER_TICKS = 10;


let verbose = false;
const say = (...a: unknown[]) => { if (verbose) console.log(...a); };

async function seedRolesAndUsers() {
  const roles: Record<string, string> = {};
  for (const r of ROLE_DEFS) {
    const row = await db.role.create({ data: r });
    roles[r.key] = row.id;
  }

  // A broad canonical agency list — union of every AgencyRow.name used across all four scenarios.
  const agencyNames = new Set<string>();
  for (const data of Object.values(fixtures)) for (const a of data.agencies) agencyNames.add(a.name);
  const agencies: Record<string, string> = {};
  for (const name of agencyNames) {
    const kind = /NDRF|SDRF|Army|Navy|Air Force|Coast Guard|Rifles|ITBP|BRO|Fire|Police|Home Guard/i.test(name) ? 'Response' : 'Administration';
    const row = await db.agency.create({ data: { name, kind } });
    agencies[name] = row.id;
  }

  // Hardcoded accounts (users.ts) -> in-memory user table; login/JWT auth read them from there.
  const hashes = new Map<string, string>();
  for (const u of DEMO_USERS) {
    if (!hashes.has(u.password)) hashes.set(u.password, await hashPassword(u.password));
    await db.user.create({
      data: { email: u.email, name: u.name, roleId: roles[u.role], agencyId: u.agency ? agencies[u.agency] ?? null : null, passwordHash: hashes.get(u.password) },
    });
  }

  return { agencies };
}

/** Positions (formerly PostGIS points) are plain lat/lng fields on the row. */
async function setPos(table: string, id: string, pos: [number, number], _column = 'pos') {
  const delegate = table.charAt(0).toLowerCase() + table.slice(1);
  await db[delegate].update({ where: { id }, data: { lat: pos[0], lng: pos[1] } });
}

async function seedScenario(hazard: HazardMode, data: Omit<ScenarioData, 'kpis'>, agencies: Record<string, string>) {
  const scenario = await db.scenario.create({
    data: {
      hazard: M.hazardToDb[hazard] as never, title: data.title, region: data.region,
      narrative: data.narrative, lessonsLearned: data.lessonsLearned, zoom: data.zoom,
    },
  });
  const scenarioId = scenario.id;
  await db.scenario.update({ where: { id: scenarioId }, data: { lat: data.center[0], lng: data.center[1] } });

  for (const d of data.districts) {
    const row = await db.district.create({ data: { scenarioId, name: d.name, populationAffected: d.populationAffected, severity: M.severityToDb[d.severity] as never } });
    await setPos('District', row.id, d.center, 'center');
  }

  for (const v of data.settlements) {
    const row = await db.village.create({ data: { scenarioId, name: v.name, kind: M.settlementKindToDb[v.kind] as never, population: v.population, occupancy: v.occupancy } });
    await setPos('Village', row.id, v.pos);
  }

  for (const s of data.sensors) {
    const row = await db.sensor.create({ data: { scenarioId, kind: M.sensorKindToDb[s.kind] as never, name: s.name, status: M.sensorStatusToDb[s.status] as never } });
    await setPos('Sensor', row.id, s.pos);
    if (s.reading) {
      const numeric = parseFloat(s.reading);
      await db.sensorReading.create({ data: { sensorId: row.id, reading: s.reading, value: Number.isFinite(numeric) ? numeric : null } });
    }
  }

  await db.hazardFootprint.create({
    data: { scenarioId, kind: M.hazardToDb[data.footprint.kind] as never, track: data.footprint.track ?? null, cone: data.footprint.cone ?? null, extent: data.footprint.extent ?? null, zones: data.footprint.zones ?? null },
  });

  for (const r of data.roads) {
    await db.infrastructure.create({ data: { scenarioId, kind: M.infraKindToDb[r.kind] as never, name: r.name, status: M.infraStatusToDb[r.status] as never, path: r.path } });
  }
  for (const p of data.infraPoints) {
    const row = await db.infrastructure.create({ data: { scenarioId, kind: M.infraKindToDb[p.kind] as never, name: p.name, status: M.infraStatusToDb[p.status] as never } });
    await setPos('Infrastructure', row.id, p.pos);
  }

  for (const u of data.utilities) await db.utilityStatus.create({ data: { scenarioId, district: u.district, power: u.power, telecom: u.telecom, water: u.water } });
  for (const m of data.movingAssets) await db.movingAsset.create({ data: { scenarioId, kind: M.movingKindToDb[m.kind] as never, name: m.name, path: m.path } });
  for (const a of data.alerts) await db.alert.create({ data: { scenarioId, severity: M.alertSeverityToDb[a.severity] as never, title: a.title, meaning: a.meaning, action: a.action, time: new Date(a.time), acknowledged: !!a.acknowledged } });
  for (const t of data.timeline) await db.timelineEvent.create({ data: { scenarioId, hour: t.hour, text: t.text } });
  for (const i of data.incidents) await db.incident.create({ data: { scenarioId, time: new Date(i.time), location: i.location, text: i.text } });

  // The 43-KPI catalog (brief §4), same definitions for every hazard — only
  // the numeric values differ per scenario (seed/kpiValues.ts). Every KPI is
  // seeded Simulated/Derived and Illustrative — this PoC never claims Live.
  const values = kpiValuesFor(hazard);
  const polarityToDb: Record<string, string> = { higher_better: 'HIGHER_BETTER', lower_better: 'LOWER_BETTER', neutral: 'NEUTRAL', target_band: 'TARGET_BAND' };
  const displayTypeToDb: Record<string, string> = { chart: 'CHART', table: 'TABLE' };
  const moduleToDb: Record<string, string> = { situational_awareness: 'SITUATIONAL_AWARENESS', resources: 'RESOURCES', ndrf: 'NDRF', operations: 'OPERATIONS', after_action: 'AFTER_ACTION' };
  const toneForPolarity = (polarity: string): string => (polarity === 'higher_better' ? 'SUCCESS' : polarity === 'lower_better' ? 'WARNING' : 'ACCENT');

  let kpisSeeded = 0;
  for (const meta of KPI_CATALOG) {
    if (meta.hazards && !meta.hazards.includes(hazard)) continue;
    kpisSeeded += 1;
    const v = values[meta.key];
    const goodUp = meta.polarity === 'higher_better';
    const kpiRow = await db.scenarioKpi.create({
      data: {
        scenarioId, key: meta.key, module: moduleToDb[meta.module] as never, label: meta.label, description: meta.description,
        unit: meta.unit, tone: toneForPolarity(meta.polarity) as never, footText: meta.description, goodUp, fmt: M.fmtToDb[meta.fmt] as never,
        definition: meta.contextualExplanation,
        target: v.target, comparisonPeriodLabel: 'vs previous 24h',
        sourceEntity: meta.sourceEntity, sourceDocument: meta.sourceDocument,
        // Provenance/verification are forced to Simulated/Unverified in this PoC regardless of what a real
        // deployment would use (meta.provenance) — see brief §2: "every chip must read Simulated".
        provenance: meta.provenance === 'derived' ? 'DERIVED' : 'SIMULATED',
        verification: 'UNVERIFIED',
        derivedFrom: meta.derivedFrom ?? null,
        polarity: polarityToDb[meta.polarity] as never,
        thresholdWarning: v.thresholdWarning, thresholdCritical: v.thresholdCritical,
        contextualExplanation: meta.contextualExplanation, drillDownTarget: meta.drillDownTarget,
        displayType: displayTypeToDb[meta.displayType] as never, insightKind: meta.insightKind,
      },
    });
    // The pre-event history backfill (negative-tick SEED snapshots) is written by `calibrateKpis`
    // below, once every scenario exists and the live engine can supply the real current value.
    void kpiRow;
  }

  for (const s of data.stock) await db.stockLevel.create({ data: { scenarioId, name: s.name, pct: s.pct, hoursLeft: s.hoursLeft, tone: M.toneToDb[s.tone] as never } });

  for (const a of data.assets) {
    const ownerAgencyId = agencies[a.owner] ?? null;
    const row = await db.asset.create({
      data: { scenarioId, name: a.name, category: a.category, status: M.assetStatusToDb[a.status] as never, ownerAgencyId, custodian: a.custodian, requestableBy: a.requestableBy, qty: a.qty },
    });
    await setPos('Asset', row.id, a.pos);
  }

  for (const t of data.ndrfTeams) {
    const agencyId =
      /NDRF/i.test(t.battalion) ? agencies['NDRF'] ?? null :
      /SDRF/i.test(t.battalion) ? Object.entries(agencies).find(([n]) => /SDRF/i.test(n))?.[1] ?? null :
      /Assam Rifles/i.test(t.battalion) ? agencies['Assam Rifles'] ?? null :
      null;
    const row = await db.ndrfTeam.create({
      data: { scenarioId, agencyId, battalion: t.battalion, responseHrs: t.responseHrs, strength: t.strength, specialisation: t.specialisation, equipment: t.equipment, task: t.task, status: M.teamStatusToDb[t.status] as never, rescues: t.rescues },
    });
    await setPos('NdrfTeam', row.id, t.pos);
    await db.teamAssignment.create({ data: { teamId: row.id, task: t.task, status: M.teamStatusToDb[t.status] as never } });
  }

  for (const a of data.agencies) await db.agencyRow.create({ data: { scenarioId, name: a.name, role: a.role, tasks: a.tasks, liaison: a.liaison } });

  const channelIds: Record<string, string> = {};
  for (const c of data.commsChannels) {
    const row = await db.channel.create({ data: { scenarioId, name: c.name, fallback: M.commsFallbackToDb[c.fallback] as never, priority: M.commsPriorityToDb[c.priority] as never } });
    channelIds[c.id] = row.id;
  }
  // Sim-clock-anchored, not the fixture's own placeholder real-world date (see constants above) —
  // spaced backward from Peak response so they land in the same chronological order the fixture
  // authored them in, ending a short buffer before "now" rather than landing on it exactly.
  const peakTick = PHASE_TICKS[hazard][DEFAULT_BOOT_PHASE];
  const n = data.commsMessages.length;
  for (let i = 0; i < n; i++) {
    const m = data.commsMessages[i];
    const channelId = channelIds[m.channelId];
    if (!channelId) continue;
    const ticksBeforePeak = COMMS_MESSAGE_LAST_BUFFER_TICKS + (n - 1 - i) * COMMS_MESSAGE_SPACING_TICKS;
    const sentAt = new Date(istAt(Math.max(0, peakTick - ticksBeforePeak)));
    await db.message.create({ data: { channelId, fromLabel: m.from, text: m.text, sentAt, ack: m.ack } });
  }

  for (const r of data.supplyRoutes) {
    await db.logisticsRoute.create({ data: { scenarioId, name: r.name, path: r.path, status: r.status, alternatePath: (r.alternatePath ?? null) } });
  }

  for (const s of data.stagingAreas) {
    const row = await db.stagingArea.create({ data: { scenarioId, name: s.name, kind: s.kind } });
    await setPos('StagingArea', row.id, s.pos);
  }

  for (const c of data.convoys) {
    const row = await db.convoy.create({ data: { scenarioId, origin: c.origin, destination: c.destination, eta: new Date(c.eta), load: c.load } });
    await setPos('Convoy', row.id, c.pos);
  }

  for (const c of data.cutoffVillages) {
    const row = await db.cutoffVillage.create({ data: { scenarioId, name: c.name, people: c.people, access: M.cutoffAccessToDb[c.access] as never, etaHrs: c.etaHrs } });
    await setPos('CutoffVillage', row.id, c.pos);
  }

  // Relief camps: one per shelter-kind settlement, so /relief/gaps has real geo points to weight.
  const shelters = data.settlements.filter((s) => s.kind === 'shelter' || s.kind === 'school-shelter');
  for (const s of shelters) {
    const capacity = s.population ?? 500;
    const row = await db.reliefCamp.create({ data: { scenarioId, name: s.name, capacity, occupancy: s.occupancy ?? null } });
    await setPos('ReliefCamp', row.id, s.pos);
  }

  for (const r of data.reliefProgress) {
    await db.reliefDistribution.create({ data: { scenarioId, district: r.district, familiesIdentified: r.familiesIdentified, familiesReached: r.familiesReached, gapSeverity: M.severityToDb[r.gapSeverity] as never } });
  }

  for (const t of data.tempo) await db.tempoItem.create({ data: { scenarioId, phase: M.tempoPhaseToDb[t.phase] as never, startHr: t.startHr, endHr: t.endHr, tone: M.toneToDb[t.tone] as never } });
  for (const o of data.outcomeKpis) await db.outcomeKpi.create({ data: { scenarioId, key: o.id, label: o.label, value: o.value, unit: o.unit, tone: M.toneToDb[o.tone] as never, fmt: M.fmtToDb[o.fmt] as never } });
  await db.execChart.create({ data: { scenarioId, data: data.execCharts } });

  const gapIds: Record<string, string> = {};
  for (const g of data.gaps) {
    const row = await db.gap.create({ data: { scenarioId, title: g.title, location: g.location, impact: g.impact, rootCause: g.rootCause, severity: M.severityToDb[g.severity] as never } });
    await setPos('Gap', row.id, g.pos);
    gapIds[g.id] = row.id;
  }
  for (const t of data.training) {
    const gapId = gapIds[t.gapId];
    if (!gapId) continue;
    await db.trainingRecommendation.create({ data: { gapId, recommendation: t.recommendation, kind: t.kind } });
  }

  for (const r of data.readiness) await db.readinessScore.create({ data: { scenarioId, district: r.district, agency: r.agency, rag: M.ragToDb[r.rag] as never } });
  for (const c of data.trainingCalendar) await db.trainingCalendarItem.create({ data: { scenarioId, month: c.month, activity: c.activity } });
  for (let i = 0; i < data.differentlyNextTime.length; i++) {
    await db.differentlyNextTimeItem.create({ data: { scenarioId, text: data.differentlyNextTime[i], sortOrder: i } });
  }

  // The 10 table-KPI row sets (brief §3/§7), derived from this scenario's own districts/settlements/gaps/etc.
  const insightRows = buildOperationalInsights(hazard, data);
  for (const r of insightRows) {
    const row = await db.operationalInsightRow.create({
      data: {
        scenarioId, kind: r.kind, title: r.title, district: r.district, status: r.status,
        severity: r.severity, reportingAgency: r.reportingAgency, fields: r.fields,
      },
    });
    if (r.pos) await setPos('OperationalInsightRow', row.id, r.pos);
  }

  // Hazard-specific primary sources for the Sources panel (brief §2/§4).
  for (let i = 0; i < HAZARD_SOURCES[hazard].length; i++) {
    const s = HAZARD_SOURCES[hazard][i];
    await db.source.create({ data: { scenarioId, name: s.name, provides: s.provides, provenance: s.provenance.toUpperCase() as never, externalUrl: s.externalUrl, verified: s.verified, sortOrder: i } });
  }

  say(`  seeded ${hazard}: ${data.districts.length} districts, ${data.sensors.length} sensors, ${data.assets.length} assets, ${data.ndrfTeams.length} NDRF teams, ${kpisSeeded} KPIs, ${insightRows.length} operational-insight rows`);
}

/** Fills the in-memory store from the fixtures. Called once at start-up (see db.ts initDb). */
export async function seedDatabase(options: { verbose?: boolean } = {}) {
  verbose = !!options.verbose;
  say('Seeding roles, agencies and demo users...');
  const { agencies } = await seedRolesAndUsers();

  say('Seeding global sources...');
  for (let i = 0; i < GLOBAL_SOURCES.length; i++) {
    const s = GLOBAL_SOURCES[i];
    await db.source.create({ data: { scenarioId: null, name: s.name, provides: s.provides, provenance: s.provenance.toUpperCase() as never, externalUrl: s.externalUrl, verified: s.verified, sortOrder: i } });
  }

  say('Seeding scenarios...');
  for (const [hazard, data] of Object.entries(fixtures) as [HazardMode, Omit<ScenarioData, 'kpis'>][]) {
    await seedScenario(hazard, data, agencies);
  }

  say('\nCalibrating KPI targets, thresholds and history against the live engine...');
  await calibrateKpis(Object.keys(fixtures) as HazardMode[]);

  say('\nValidating the KPI contract (brief §1 acceptance check)...');
  await validateKpiContract();

  say('\nDone. Demo logins:');
  say('  admin                      — Admin (password: Astrikos2026)');
  say('\n  The rest use password: Demo1234!');
  say('  commander@geointel.demo    — Commander');
  say('  officer.ndrf@geointel.demo — Agency Officer (NDRF)');
  say('  officer.iaf@geointel.demo  — Agency Officer (Indian Air Force)');
  say('  analyst@geointel.demo      — Analyst');
  say('  viewer@geointel.demo       — Viewer / Presentation');
}
