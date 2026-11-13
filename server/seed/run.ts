import { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { pointSql } from '../lib/geo.js';
import { hashPassword } from '../plugins/auth.js';
import { fixtures } from './fixtures/index.js';
import { kpiHistory } from './lib/rng.js';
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

async function wipe() {
  await prisma.export.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.refreshToken.deleteMany();
  // Global sources have scenarioId = null, so they are NOT cascade-deleted by
  // the Scenario wipe below — without this, re-seeding repeatedly accumulates
  // duplicate global source rows forever.
  await prisma.source.deleteMany();
  await prisma.scenario.deleteMany();
  await prisma.user.deleteMany();
  await prisma.agency.deleteMany();
  await prisma.role.deleteMany();
}

async function seedRolesAndUsers() {
  const roleDefs = [
    { key: 'ADMIN', label: 'Admin', description: 'Manages users, agencies and platform settings.' },
    { key: 'COMMANDER', label: 'Commander', description: 'Full operational control and approvals (NDRF / Army / State).' },
    { key: 'AGENCY_OFFICER', label: 'Agency Officer', description: "Sees and updates only their own agency's assets, teams and tasks." },
    { key: 'ANALYST', label: 'Analyst', description: 'Read-only, plus analytics and exports.' },
    { key: 'VIEWER', label: 'Viewer / Presentation', description: 'Read-only demo account for presentations.' },
  ] as const;
  const roles: Record<string, string> = {};
  for (const r of roleDefs) {
    const row = await prisma.role.create({ data: r });
    roles[r.key] = row.id;
  }

  // A broad canonical agency list — union of every AgencyRow.name used across all four scenarios.
  const agencyNames = new Set<string>();
  for (const data of Object.values(fixtures)) for (const a of data.agencies) agencyNames.add(a.name);
  const agencies: Record<string, string> = {};
  for (const name of agencyNames) {
    const kind = /NDRF|SDRF|Army|Navy|Air Force|Coast Guard|Rifles|ITBP|BRO|Fire|Police|Home Guard/i.test(name) ? 'Response' : 'Administration';
    const row = await prisma.agency.create({ data: { name, kind } });
    agencies[name] = row.id;
  }

  const demoPassword = await hashPassword('Demo1234!');
  const adminPassword = await hashPassword('Astrikos2026');
  const ndrfAgencyId = agencies['NDRF'] ?? null;
  const iafAgencyId = agencies['Indian Air Force'] ?? null;

  const users = [
    { email: 'admin', name: 'Admin', roleId: roles.ADMIN, agencyId: null, passwordHash: adminPassword },
    { email: 'commander@geointel.demo', name: 'Commander (Demo)', roleId: roles.COMMANDER, agencyId: null, passwordHash: demoPassword },
    { email: 'officer.ndrf@geointel.demo', name: 'NDRF Agency Officer (Demo)', roleId: roles.AGENCY_OFFICER, agencyId: ndrfAgencyId, passwordHash: demoPassword },
    { email: 'officer.iaf@geointel.demo', name: 'IAF Agency Officer (Demo)', roleId: roles.AGENCY_OFFICER, agencyId: iafAgencyId, passwordHash: demoPassword },
    { email: 'analyst@geointel.demo', name: 'Analyst (Demo)', roleId: roles.ANALYST, agencyId: null, passwordHash: demoPassword },
    { email: 'viewer@geointel.demo', name: 'Viewer (Demo)', roleId: roles.VIEWER, agencyId: null, passwordHash: demoPassword },
  ];
  for (const u of users) {
    await prisma.user.create({ data: { email: u.email, name: u.name, roleId: u.roleId, agencyId: u.agencyId, passwordHash: u.passwordHash } });
  }

  return { agencies };
}

async function setPos(table: string, id: string, pos: [number, number], column = 'pos') {
  await prisma.$executeRaw(Prisma.sql`UPDATE ${Prisma.raw(`"${table}"`)} SET ${Prisma.raw(`"${column}"`)} = ${pointSql(pos[0], pos[1])} WHERE id = ${id}`);
}

async function seedScenario(hazard: HazardMode, data: Omit<ScenarioData, 'kpis'>, agencies: Record<string, string>) {
  const scenario = await prisma.scenario.create({
    data: {
      hazard: M.hazardToDb[hazard] as never, title: data.title, region: data.region,
      narrative: data.narrative, lessonsLearned: data.lessonsLearned, zoom: data.zoom,
    },
  });
  const scenarioId = scenario.id;
  await prisma.$executeRaw(Prisma.sql`UPDATE "Scenario" SET center = ${pointSql(data.center[0], data.center[1])} WHERE id = ${scenarioId}`);

  for (const d of data.districts) {
    const row = await prisma.district.create({ data: { scenarioId, name: d.name, populationAffected: d.populationAffected, severity: M.severityToDb[d.severity] as never } });
    await setPos('District', row.id, d.center, 'center');
  }

  for (const v of data.settlements) {
    const row = await prisma.village.create({ data: { scenarioId, name: v.name, kind: M.settlementKindToDb[v.kind] as never, population: v.population, occupancy: v.occupancy } });
    await setPos('Village', row.id, v.pos);
  }

  for (const s of data.sensors) {
    const row = await prisma.sensor.create({ data: { scenarioId, kind: M.sensorKindToDb[s.kind] as never, name: s.name, status: M.sensorStatusToDb[s.status] as never } });
    await setPos('Sensor', row.id, s.pos);
    if (s.reading) {
      const numeric = parseFloat(s.reading);
      await prisma.sensorReading.create({ data: { sensorId: row.id, reading: s.reading, value: Number.isFinite(numeric) ? numeric : null } });
    }
  }

  await prisma.hazardFootprint.create({
    data: { scenarioId, kind: M.hazardToDb[data.footprint.kind] as never, track: data.footprint.track ?? Prisma.JsonNull, cone: data.footprint.cone ?? Prisma.JsonNull, extent: data.footprint.extent ?? Prisma.JsonNull, zones: data.footprint.zones ?? Prisma.JsonNull },
  });

  for (const r of data.roads) {
    await prisma.infrastructure.create({ data: { scenarioId, kind: M.infraKindToDb[r.kind] as never, name: r.name, status: M.infraStatusToDb[r.status] as never, path: r.path as unknown as Prisma.InputJsonValue } });
  }
  for (const p of data.infraPoints) {
    const row = await prisma.infrastructure.create({ data: { scenarioId, kind: M.infraKindToDb[p.kind] as never, name: p.name, status: M.infraStatusToDb[p.status] as never } });
    await setPos('Infrastructure', row.id, p.pos);
  }

  for (const u of data.utilities) await prisma.utilityStatus.create({ data: { scenarioId, district: u.district, power: u.power, telecom: u.telecom, water: u.water } });
  for (const m of data.movingAssets) await prisma.movingAsset.create({ data: { scenarioId, kind: M.movingKindToDb[m.kind] as never, name: m.name, path: m.path as unknown as Prisma.InputJsonValue } });
  for (const a of data.alerts) await prisma.alert.create({ data: { scenarioId, severity: M.alertSeverityToDb[a.severity] as never, title: a.title, meaning: a.meaning, action: a.action, time: new Date(a.time), acknowledged: !!a.acknowledged } });
  for (const t of data.timeline) await prisma.timelineEvent.create({ data: { scenarioId, hour: t.hour, text: t.text } });
  for (const i of data.incidents) await prisma.incident.create({ data: { scenarioId, time: new Date(i.time), location: i.location, text: i.text } });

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
    const kpiRow = await prisma.scenarioKpi.create({
      data: {
        scenarioId, key: meta.key, module: moduleToDb[meta.module] as never, label: meta.label, description: meta.description,
        unit: meta.unit, tone: toneForPolarity(meta.polarity) as never, footText: meta.description, goodUp, fmt: M.fmtToDb[meta.fmt] as never,
        definition: meta.contextualExplanation,
        target: v.target, comparisonPeriodLabel: 'vs previous 24h',
        sourceEntity: meta.sourceEntity, sourceDocument: meta.sourceDocument,
        // Provenance/verification are forced to Simulated/Illustrative in this PoC regardless of what a real
        // deployment would use (meta.provenance) — see brief §2: "every chip must read Simulated".
        provenance: meta.provenance === 'derived' ? 'DERIVED' : 'SIMULATED',
        verification: 'ILLUSTRATIVE',
        derivedFrom: meta.derivedFrom ?? Prisma.JsonNull,
        polarity: polarityToDb[meta.polarity] as never,
        thresholdWarning: v.thresholdWarning, thresholdCritical: v.thresholdCritical,
        contextualExplanation: meta.contextualExplanation, drillDownTarget: meta.drillDownTarget,
        displayType: displayTypeToDb[meta.displayType] as never, insightKind: meta.insightKind,
      },
    });
    const history = kpiHistory(`${hazard}:${meta.key}`, v.value);
    const now = Date.now();
    await prisma.kpiSnapshot.createMany({
      // SEED rows predate the live engine entirely, so they get a negative tick (ticks "before" 0) —
      // ordering by tick alongside LIVE rows still makes sense, and `simulatedAt` has nothing better
      // to be than the same wall-clock backfill timestamp `recordedAt` already uses.
      data: history.map((h) => {
        const recordedAt = new Date(now - h.hoursAgo * 3600 * 1000);
        return { kpiId: kpiRow.id, value: h.value, recordedAt, source: 'SEED' as const, tick: -Math.round(h.hoursAgo * 3600), simulatedAt: recordedAt };
      }),
    });
  }

  for (const s of data.stock) await prisma.stockLevel.create({ data: { scenarioId, name: s.name, pct: s.pct, hoursLeft: s.hoursLeft, tone: M.toneToDb[s.tone] as never } });

  for (const a of data.assets) {
    const ownerAgencyId = agencies[a.owner] ?? null;
    const row = await prisma.asset.create({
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
    const row = await prisma.ndrfTeam.create({
      data: { scenarioId, agencyId, battalion: t.battalion, responseHrs: t.responseHrs, strength: t.strength, specialisation: t.specialisation, equipment: t.equipment as unknown as Prisma.InputJsonValue, task: t.task, status: M.teamStatusToDb[t.status] as never, rescues: t.rescues },
    });
    await setPos('NdrfTeam', row.id, t.pos);
    await prisma.teamAssignment.create({ data: { teamId: row.id, task: t.task, status: M.teamStatusToDb[t.status] as never } });
  }

  for (const a of data.agencies) await prisma.agencyRow.create({ data: { scenarioId, name: a.name, role: a.role, tasks: a.tasks, liaison: a.liaison } });

  const channelIds: Record<string, string> = {};
  for (const c of data.commsChannels) {
    const row = await prisma.channel.create({ data: { scenarioId, name: c.name, fallback: M.commsFallbackToDb[c.fallback] as never, priority: M.commsPriorityToDb[c.priority] as never } });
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
    await prisma.message.create({ data: { channelId, fromLabel: m.from, text: m.text, sentAt, ack: m.ack } });
  }

  for (const r of data.supplyRoutes) {
    await prisma.logisticsRoute.create({ data: { scenarioId, name: r.name, path: r.path as unknown as Prisma.InputJsonValue, status: r.status, alternatePath: (r.alternatePath ?? Prisma.JsonNull) as Prisma.InputJsonValue } });
  }

  for (const s of data.stagingAreas) {
    const row = await prisma.stagingArea.create({ data: { scenarioId, name: s.name, kind: s.kind } });
    await setPos('StagingArea', row.id, s.pos);
  }

  for (const c of data.convoys) {
    const row = await prisma.convoy.create({ data: { scenarioId, origin: c.origin, destination: c.destination, eta: new Date(c.eta), load: c.load } });
    await setPos('Convoy', row.id, c.pos);
  }

  for (const c of data.cutoffVillages) {
    const row = await prisma.cutoffVillage.create({ data: { scenarioId, name: c.name, people: c.people, access: M.cutoffAccessToDb[c.access] as never, etaHrs: c.etaHrs } });
    await setPos('CutoffVillage', row.id, c.pos);
  }

  // Relief camps: one per shelter-kind settlement, so /relief/gaps has real geo points to weight.
  const shelters = data.settlements.filter((s) => s.kind === 'shelter' || s.kind === 'school-shelter');
  for (const s of shelters) {
    const capacity = s.population ?? 500;
    const row = await prisma.reliefCamp.create({ data: { scenarioId, name: s.name, capacity, occupancy: s.occupancy ?? null } });
    await setPos('ReliefCamp', row.id, s.pos);
  }

  for (const r of data.reliefProgress) {
    await prisma.reliefDistribution.create({ data: { scenarioId, district: r.district, familiesIdentified: r.familiesIdentified, familiesReached: r.familiesReached, gapSeverity: M.severityToDb[r.gapSeverity] as never } });
  }

  for (const t of data.tempo) await prisma.tempoItem.create({ data: { scenarioId, phase: M.tempoPhaseToDb[t.phase] as never, startHr: t.startHr, endHr: t.endHr, tone: M.toneToDb[t.tone] as never } });
  for (const o of data.outcomeKpis) await prisma.outcomeKpi.create({ data: { scenarioId, key: o.id, label: o.label, value: o.value, unit: o.unit, tone: M.toneToDb[o.tone] as never, fmt: M.fmtToDb[o.fmt] as never } });
  await prisma.execChart.create({ data: { scenarioId, data: data.execCharts as unknown as Prisma.InputJsonValue } });

  const gapIds: Record<string, string> = {};
  for (const g of data.gaps) {
    const row = await prisma.gap.create({ data: { scenarioId, title: g.title, location: g.location, impact: g.impact, rootCause: g.rootCause, severity: M.severityToDb[g.severity] as never } });
    await setPos('Gap', row.id, g.pos);
    gapIds[g.id] = row.id;
  }
  for (const t of data.training) {
    const gapId = gapIds[t.gapId];
    if (!gapId) continue;
    await prisma.trainingRecommendation.create({ data: { gapId, recommendation: t.recommendation, kind: t.kind } });
  }

  for (const r of data.readiness) await prisma.readinessScore.create({ data: { scenarioId, district: r.district, agency: r.agency, rag: M.ragToDb[r.rag] as never } });
  for (const c of data.trainingCalendar) await prisma.trainingCalendarItem.create({ data: { scenarioId, month: c.month, activity: c.activity } });
  for (let i = 0; i < data.differentlyNextTime.length; i++) {
    await prisma.differentlyNextTimeItem.create({ data: { scenarioId, text: data.differentlyNextTime[i], sortOrder: i } });
  }

  // The 10 table-KPI row sets (brief §3/§7), derived from this scenario's own districts/settlements/gaps/etc.
  const insightRows = buildOperationalInsights(hazard, data);
  for (const r of insightRows) {
    const row = await prisma.operationalInsightRow.create({
      data: {
        scenarioId, kind: r.kind, title: r.title, district: r.district, status: r.status,
        severity: r.severity, reportingAgency: r.reportingAgency, fields: r.fields as unknown as Prisma.InputJsonValue,
      },
    });
    if (r.pos) await setPos('OperationalInsightRow', row.id, r.pos);
  }

  // Hazard-specific primary sources for the Sources panel (brief §2/§4).
  for (let i = 0; i < HAZARD_SOURCES[hazard].length; i++) {
    const s = HAZARD_SOURCES[hazard][i];
    await prisma.source.create({ data: { scenarioId, name: s.name, provides: s.provides, provenance: s.provenance.toUpperCase() as never, externalUrl: s.externalUrl, verified: s.verified, sortOrder: i } });
  }

  console.log(`  seeded ${hazard}: ${data.districts.length} districts, ${data.sensors.length} sensors, ${data.assets.length} assets, ${data.ndrfTeams.length} NDRF teams, ${kpisSeeded} KPIs, ${insightRows.length} operational-insight rows`);
}

async function main() {
  console.log('Wiping existing data...');
  await wipe();

  console.log('Seeding roles, agencies and demo users...');
  const { agencies } = await seedRolesAndUsers();

  console.log('Seeding global sources...');
  for (let i = 0; i < GLOBAL_SOURCES.length; i++) {
    const s = GLOBAL_SOURCES[i];
    await prisma.source.create({ data: { scenarioId: null, name: s.name, provides: s.provides, provenance: s.provenance.toUpperCase() as never, externalUrl: s.externalUrl, verified: s.verified, sortOrder: i } });
  }

  console.log('Seeding scenarios...');
  for (const [hazard, data] of Object.entries(fixtures) as [HazardMode, Omit<ScenarioData, 'kpis'>][]) {
    await seedScenario(hazard, data, agencies);
  }

  console.log('\nValidating the KPI contract (brief §1 acceptance check)...');
  await validateKpiContract();

  console.log('\nDone. Demo logins:');
  console.log('  admin                      — Admin (password: Astrikos2026)');
  console.log('\n  The rest use password: Demo1234!');
  console.log('  commander@geointel.demo    — Commander');
  console.log('  officer.ndrf@geointel.demo — Agency Officer (NDRF)');
  console.log('  officer.iaf@geointel.demo  — Agency Officer (Indian Air Force)');
  console.log('  analyst@geointel.demo      — Analyst');
  console.log('  viewer@geointel.demo       — Viewer / Presentation');
}

main()
  .catch((err) => { console.error(err); process.exitCode = 1; })
  .finally(async () => { await prisma.$disconnect(); });
