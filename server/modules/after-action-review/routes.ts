import type { FastifyInstance } from 'fastify';
import { hazardModeSchema } from '@shared';
import { prisma } from '../../db.js';
import { authenticate } from '../../plugins/auth.js';
import { resolveScenarioId } from '../../lib/scenarioRepo.js';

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
  return id;
}

export async function afterActionRoutes(app: FastifyInstance) {
  app.get('/analytics', { preHandler: authenticate }, async (req, reply) => {
    const scenarioId = await scenarioIdOr404(req.query as Record<string, string>, reply);
    if (!scenarioId) return;
    const [outcomeKpis, execChart] = await Promise.all([
      prisma.outcomeKpi.findMany({ where: { scenarioId } }),
      prisma.execChart.findUnique({ where: { scenarioId } }),
    ]);
    reply.send({
      outcomeKpis: outcomeKpis.map((o) => ({ id: o.key, label: o.label, value: o.value, unit: o.unit, tone: toneFromDb[o.tone], fmt: fmtFromDb[o.fmt] })),
      execCharts: execChart?.data ?? null,
    });
  });

  app.get('/gaps', { preHandler: authenticate }, async (req, reply) => {
    const scenarioId = await scenarioIdOr404(req.query as Record<string, string>, reply);
    if (!scenarioId) return;
    const gaps = await prisma.gap.findMany({ where: { scenarioId }, include: { training: true } });
    reply.send(gaps.map((g) => ({
      id: g.id, title: g.title, location: g.location, impact: g.impact, rootCause: g.rootCause, severity: severityFromDb[g.severity],
      training: g.training.map((t) => ({ recommendation: t.recommendation, kind: t.kind })),
    })));
  });

  app.get('/readiness', { preHandler: authenticate }, async (req, reply) => {
    const scenarioId = await scenarioIdOr404(req.query as Record<string, string>, reply);
    if (!scenarioId) return;
    const [readiness, calendar, differently] = await Promise.all([
      prisma.readinessScore.findMany({ where: { scenarioId } }),
      prisma.trainingCalendarItem.findMany({ where: { scenarioId } }),
      prisma.differentlyNextTimeItem.findMany({ where: { scenarioId }, orderBy: { sortOrder: 'asc' } }),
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
    const scenarioId = await scenarioIdOr404(req.query as Record<string, string>, reply);
    if (!scenarioId) return;

    const events = await prisma.simulationEvent.findMany({ where: { scenarioId }, orderBy: { tick: 'asc' } });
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
