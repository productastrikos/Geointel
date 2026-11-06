import { prisma } from '../db.js';
import { deriveKpis } from '@simulation';
import type { SimulationState, SimulationEventRecord } from '@simulation';

const kpiIdCache = new Map<string, Record<string, string>>(); // scenarioId -> { kpiKey: scenarioKpiRowId }

async function kpiIdsFor(scenarioId: string): Promise<Record<string, string>> {
  const cached = kpiIdCache.get(scenarioId);
  if (cached) return cached;
  const rows = await prisma.scenarioKpi.findMany({ where: { scenarioId }, select: { id: true, key: true } });
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.id;
  kpiIdCache.set(scenarioId, map);
  return map;
}

/**
 * Writes one KpiSnapshot row per catalog KPI the scenario actually seeded, at 1-minute resolution.
 * `recordedAt` is real wall-clock time (not `state.at`, which is simulated time anchored to a fixed
 * epoch far in the past) — history ordering depends on these rows always sorting after the seeded
 * `SEED` backfill, which they only do if they carry a real, ever-increasing timestamp.
 */
export async function persistKpiSnapshots(scenarioId: string, state: SimulationState): Promise<void> {
  const ids = await kpiIdsFor(scenarioId);
  const values = deriveKpis(state);
  const recordedAt = new Date();
  const tick = state.tick;
  const simulatedAt = new Date(state.at);
  const data = Object.entries(values)
    .filter(([key]) => ids[key])
    .map(([key, value]) => ({ kpiId: ids[key], value, recordedAt, source: 'LIVE' as const, tick, simulatedAt }));
  if (data.length === 0) return;
  await prisma.kpiSnapshot.createMany({ data });
}

/** Full-state blob (brief: every 30 seconds, and on pause). */
export async function persistStateSnapshot(scenarioId: string, state: SimulationState): Promise<void> {
  await prisma.simulationSnapshot.create({
    data: { scenarioId, tick: state.tick, at: new Date(state.at), state: state as never },
  });
}

/** Granular event log — the history After-Action replay reads response times and dispatch records from. */
export async function persistEvents(scenarioId: string, events: SimulationEventRecord[]): Promise<void> {
  if (events.length === 0) return;
  await prisma.simulationEvent.createMany({
    data: events.map((e) => ({
      scenarioId, tick: e.tick, at: new Date(e.at), kind: e.kind, entityType: e.entityType, entityId: e.entityId, data: e.data as never,
    })),
  });
}

/**
 * Clears a scenario's recorded tick history before a fresh in-memory engine starts ticking from 0
 * again (server restart or an explicit reset) — otherwise the next run's tick numbers would collide
 * with the previous run's already-persisted events/snapshots/KPI history in the replay log.
 */
export async function clearSimulationHistory(scenarioId: string): Promise<void> {
  await prisma.$transaction([
    prisma.simulationEvent.deleteMany({ where: { scenarioId } }),
    prisma.simulationSnapshot.deleteMany({ where: { scenarioId } }),
    // Only ever the LIVE rows a previous engine lifetime wrote — the SEED backfill (the pre-event
    // baseline history) must survive every restart/reset.
    prisma.kpiSnapshot.deleteMany({ where: { source: 'LIVE', kpi: { scenarioId } } }),
  ]);
}
