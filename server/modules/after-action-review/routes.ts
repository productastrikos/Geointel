import type { FastifyInstance } from 'fastify';
import { hazardModeSchema } from '@shared';
import { liveResponseTimeByDistrict, liveSuppliesDeliveredVsPlanned } from '@simulation';
import { db } from '../../db.js';
import { authenticate } from '../../plugins/auth.js';
import { resolveScenarioId } from '../../lib/scenarioRepo.js';
import { getEngine } from '../../simulation/engine.js';

const TICKS_PER_SIMULATED_HOUR = 400 / 72;

const toneFromDb: Record<string, string> = { ACCENT: 'accent', INFO: 'info', SUCCESS: 'success', WARNING: 'warning', DANGER: 'danger', NEUTRAL: 'neutral' };
const fmtFromDb: Record<string, string> = { COUNT: 'count', PCT: 'pct', FULL: 'full' };
const ragFromDb: Record<string, string> = { NORMAL: 'normal', WARNING: 'warning', CRITICAL: 'critical' };
const severityFromDb: Record<string, string> = { LOW: 'low', MEDIUM: 'medium', HIGH: 'high', CRITICAL: 'critical' };

async function scenarioIdOr404(query: Record<string, string>, reply: import('fastify').FastifyReply) {
  const hazard = hazardModeSchema.safeParse(query.scenarioHazard);
  if (!hazard.success) {
    reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
    return null;
  }
  const id = await resolveScenarioId(hazard.data);
  if (!id) {
    reply.code(404).send({ error: 'not_found', message: 'Scenario not found.' });
    return null;
  }
  return { scenarioId: id, hazard: hazard.data };
}

/** Buckets a kind's events by elapsed simulated hour, summing a numeric field off each event's
 * `data` — the one real, growing time series behind "Rescues per hour" and "Evacuation progress"
 * (replacing their old static seed-JSON curves), sourced from the same persisted `SimulationEvent`
 * log the Replay panel already reads, not a second, parallel history. */
function bucketEventsByHour(
  events: { tick: number; data: unknown }[], onsetTick: number, field: string,
): Map<number, number> {
  const perHour = new Map<number, number>();
  for (const e of events) {
    const hour = Math.floor((e.tick - onsetTick) / TICKS_PER_SIMULATED_HOUR);
    const delta = Number((e.data as Record<string, unknown>)[field]) || 0;
    perHour.set(hour, (perHour.get(hour) ?? 0) + delta);
  }
  return perHour;
}

export async function afterActionRoutes(app: FastifyInstance) {
  app.get('/analytics', { preHandler: authenticate }, async (req, reply) => {
    const resolved = await scenarioIdOr404(req.query as Record<string, string>, reply);
    if (!resolved) return;
    const { scenarioId, hazard } = resolved;
    const [outcomeKpis, execChart] = await Promise.all([
      db.outcomeKpi.findMany({ where: { scenarioId } }),
      db.execChart.findUnique({ where: { scenarioId } }),
    ]);

    const staticCharts = execChart?.data as Record<string, unknown> | null;
    const engine = getEngine(hazard);
    let execCharts = staticCharts;
    if (engine) {
      // Four of the five series are now computed live off the real engine state / event log, so the
      // chart genuinely moves as the scenario runs rather than replaying a fixed seed curve. Agency
      // workload stays the static seed figure for now — out of scope for this pass.
      const events = await db.simulationEvent.findMany({ where: { scenarioId }, orderBy: { tick: 'asc' } });
      const onsetTick = events.find((e) => e.kind === 'hazard.onset' || e.kind === 'main_shock')?.tick ?? 0;
      const rescuePerHour = bucketEventsByHour(events.filter((e) => e.kind === 'team.rescue'), onsetTick, 'give');
      const evacPerHour = bucketEventsByHour(events.filter((e) => e.kind === 'village.evacuated'), onsetTick, 'delta');
      const totalAtRisk = engine.state.villages.reduce((s, v) => s + v.vulnerable, 0) || 1;
      const evacHours = [...evacPerHour.keys()].sort((a, b) => a - b);
      let cumulativeEvac = 0;
      execCharts = {
        responseTimeByDistrict: liveResponseTimeByDistrict(engine.state),
        rescuesPerHour: [...rescuePerHour.keys()].sort((a, b) => a - b).slice(-12)
          .map((h) => ({ label: `Hr ${h}`, value: Math.round(rescuePerHour.get(h) ?? 0) })),
        evacuationProgress: evacHours.slice(-12).map((h) => {
          cumulativeEvac += evacPerHour.get(h) ?? 0;
          return { label: `Hr ${h}`, value: Math.min(100, Math.round((cumulativeEvac / totalAtRisk) * 100)) };
        }),
        suppliesDeliveredVsPlanned: liveSuppliesDeliveredVsPlanned(engine.state),
        agencyWorkload: staticCharts?.agencyWorkload ?? [],
      };
    }

    reply.send({
      outcomeKpis: outcomeKpis.map((o) => ({ id: o.key, label: o.label, value: o.value, unit: o.unit, tone: toneFromDb[o.tone], fmt: fmtFromDb[o.fmt] })),
      execCharts,
    });
  });

  app.get('/gaps', { preHandler: authenticate }, async (req, reply) => {
    const resolved = await scenarioIdOr404(req.query as Record<string, string>, reply);
    if (!resolved) return;
    const gaps = await db.gap.findMany({ where: { scenarioId: resolved.scenarioId }, include: { training: true } });
    reply.send(gaps.map((g) => ({
      id: g.id, title: g.title, location: g.location, impact: g.impact, rootCause: g.rootCause, severity: severityFromDb[g.severity],
      training: g.training.map((t: { recommendation: string; kind: string }) => ({ recommendation: t.recommendation, kind: t.kind })),
    })));
  });

  app.get('/readiness', { preHandler: authenticate }, async (req, reply) => {
    const resolved = await scenarioIdOr404(req.query as Record<string, string>, reply);
    if (!resolved) return;
    const scenarioId = resolved.scenarioId;
    const [readiness, calendar, differently] = await Promise.all([
      db.readinessScore.findMany({ where: { scenarioId } }),
      db.trainingCalendarItem.findMany({ where: { scenarioId } }),
      db.differentlyNextTimeItem.findMany({ where: { scenarioId }, orderBy: { sortOrder: 'asc' } }),
    ]);
    reply.send({
      readiness: readiness.map((r) => ({ district: r.district, agency: r.agency, rag: ragFromDb[r.rag] })),
      trainingCalendar: calendar.map((c) => ({ month: c.month, activity: c.activity })),
      differentlyNextTime: differently.map((d) => d.text),
    });
  });

  /**
   * Real replay history from the simulation's own event log (brief: "response times and gaps
   * computed from real incident and dispatch records in the simulation") — additive, doesn't touch
   * the static /analytics, /gaps, /readiness content above. The client scrubs through `events` by
   * tick; running totals (evacuated/rescued so far) are derived client-side from each event's `data`.
   */
  app.get('/replay', { preHandler: authenticate }, async (req, reply) => {
    const resolved = await scenarioIdOr404(req.query as Record<string, string>, reply);
    if (!resolved) return;
    const scenarioId = resolved.scenarioId;

    const events = await db.simulationEvent.findMany({ where: { scenarioId }, orderBy: { tick: 'asc' } });
    const onset = events.find((e) => e.kind === 'hazard.onset' || e.kind === 'main_shock');
    const firstRescue = events.find((e) => e.kind === 'rescue.first');
    const onsetTick = onset?.tick ?? 0;
    const firstRescueMinutes = firstRescue ? Math.max(0, (firstRescue.tick - onsetTick) / 60) : null;

    reply.send({
      onsetTick,
      onsetAt: onset?.at.toISOString() ?? null,
      lastTick: events.length > 0 ? events[events.length - 1].tick : 0,
      firstRescueMinutes: firstRescueMinutes !== null ? Math.round(firstRescueMinutes * 10) / 10 : null,
      totalRescueEvents: events.filter((e) => e.kind === 'team.rescue').length,
      totalEvacuationEvents: events.filter((e) => e.kind === 'village.evacuated').length,
      events: events.map((e) => ({ tick: e.tick, at: e.at.toISOString(), kind: e.kind, entityType: e.entityType, entityId: e.entityId, data: e.data })),
    });
  });
}
