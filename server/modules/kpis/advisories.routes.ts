import type { FastifyInstance } from 'fastify';
import { hazardModeSchema, advisoryApplySchema, kpiModuleSchema } from '@shared';
import { computeAdvisorySummary } from './advisoryRules.js';
import { generateAdvisoriesForScenario, topAdvisoriesForModule, advisoryForKpi } from './advisoryEngine.js';
import { authenticate } from '../../plugins/auth.js';
import { requireRole, CAPABILITIES } from '../../plugins/rbac.js';
import { resolveScenarioId } from '../../lib/scenarioRepo.js';
import { prisma } from '../../db.js';
import { applyAdvisoryToEngine } from '../../simulation/engine.js';

async function requireScenario(query: Record<string, string>, reply: import('fastify').FastifyReply) {
  const hazard = hazardModeSchema.safeParse(query.scenarioHazard);
  if (!hazard.success) {
    reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
    return null;
  }
  const scenarioId = await resolveScenarioId(hazard.data);
  if (!scenarioId) {
    reply.code(404).send({ error: 'not_found', message: 'Scenario not found.' });
    return null;
  }
  return { scenarioId, hazard: hazard.data };
}

export async function advisoryRoutes(app: FastifyInstance) {
  // Legacy gap-count summary — still used by the header popover / page strip for the "N gaps tracked" line.
  app.get('/', { preHandler: authenticate }, async (req, reply) => {
    const query = req.query as Record<string, string>;
    const hazard = hazardModeSchema.safeParse(query.scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
      return;
    }
    const summary = await computeAdvisorySummary(hazard.data);
    if (!summary) {
      reply.code(404).send({ error: 'not_found', message: 'Scenario not found.' });
      return;
    }
    reply.send(summary);
  });

  // All structured, KPI-driven advisories for the scenario (used internally and for debugging via /docs).
  app.get('/detailed', { preHandler: authenticate }, async (req, reply) => {
    const resolved = await requireScenario(req.query as Record<string, string>, reply);
    if (!resolved) return;
    reply.send(await generateAdvisoriesForScenario(resolved.scenarioId, resolved.hazard));
  });

  // Top-3 priority actions for a module's page-level advisory strip.
  app.get('/module/:module', { preHandler: authenticate }, async (req, reply) => {
    const resolved = await requireScenario(req.query as Record<string, string>, reply);
    if (!resolved) return;
    const mod = kpiModuleSchema.safeParse((req.params as { module: string }).module);
    if (!mod.success) {
      reply.code(400).send({ error: 'validation_error', message: 'Unknown module.' });
      return;
    }
    reply.send(await topAdvisoriesForModule(resolved.scenarioId, mod.data, 3, resolved.hazard));
  });

  // The structured advisory shown in a KPI's detail drawer.
  app.get('/kpi/:kpiId', { preHandler: authenticate }, async (req, reply) => {
    const resolved = await requireScenario(req.query as Record<string, string>, reply);
    if (!resolved) return;
    const { kpiId } = req.params as { kpiId: string };
    const detail = await advisoryForKpi(resolved.scenarioId, kpiId, resolved.hazard);
    if (!detail) {
      reply.code(404).send({ error: 'not_found', message: 'KPI not found for this scenario.' });
      return;
    }
    // Overlay persisted apply-state, if this advisory was already applied.
    const applied = await prisma.advisory.findFirst({ where: { scenarioId: resolved.scenarioId, kpiId }, orderBy: { createdAt: 'desc' } });
    if (applied?.appliedAt) {
      reply.send({ ...detail, applied: true, appliedResultType: applied.appliedResultType ?? undefined, appliedResultId: applied.appliedResultId ?? undefined });
      return;
    }
    reply.send(detail);
  });

  app.post('/apply', { preHandler: [authenticate, requireRole(CAPABILITIES.applyAdvisory)] }, async (req, reply) => {
    const body = advisoryApplySchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid request.' });
      return;
    }
    const scenarioId = await resolveScenarioId(body.data.scenarioHazard);
    if (!scenarioId) {
      reply.code(404).send({ error: 'not_found', message: 'Scenario not found.' });
      return;
    }

    // advisoryId format: "kpi:<scenarioKpiId>" or "kpi:<scenarioKpiId>:ontrack" — see advisoryEngine.ts
    const parts = body.data.advisoryId.split(':');
    const scenarioKpiId = parts[1];
    const kpi = scenarioKpiId ? await prisma.scenarioKpi.findUnique({ where: { id: scenarioKpiId } }) : null;
    if (!kpi) {
      reply.code(404).send({ error: 'not_found', message: 'Advisory not found.' });
      return;
    }
    const detail = await advisoryForKpi(scenarioId, kpi.key, body.data.scenarioHazard);
    if (!detail) {
      reply.code(404).send({ error: 'not_found', message: 'Advisory not found.' });
      return;
    }

    // Also nudges the live simulation state in the advisory's direction, so the map/KPIs/tables that
    // now read from engine state reflect this action within the same tick (brief B.5).
    applyAdvisoryToEngine(body.data.scenarioHazard, kpi.key);

    // "Apply" creates a real, module-appropriate task — see README "AI advisory → Apply".
    let appliedResultType: string | null = null;
    let appliedResultId: string | null = null;

    if (kpi.module === 'RESOURCES') {
      const req2 = await prisma.assetRequest.create({
        data: { scenarioId, category: kpi.label, notes: `Auto-raised from advisory on "${kpi.label}" (${ADVISORY_SOURCE})`, requestedByUserId: req.authUser!.id },
      });
      appliedResultType = 'AssetRequest'; appliedResultId = req2.id;
    } else if (kpi.module === 'NDRF') {
      const team = await prisma.ndrfTeam.findFirst({ where: { scenarioId, status: 'ASSIGNED' } });
      if (team) {
        await prisma.ndrfTeam.update({ where: { id: team.id }, data: { status: 'EN_ROUTE' } });
        await prisma.teamAssignment.create({ data: { teamId: team.id, task: team.task, status: 'EN_ROUTE' } });
        appliedResultType = 'NdrfTask'; appliedResultId = team.id;
      } else {
        const item = await prisma.operationsPlanItem.create({ data: { scenarioId, need: kpi.label, createdByUserId: req.authUser!.id } });
        appliedResultType = 'OperationsPlanItem'; appliedResultId = item.id;
      }
    } else {
      const item = await prisma.operationsPlanItem.create({ data: { scenarioId, need: kpi.label, createdByUserId: req.authUser!.id } });
      appliedResultType = 'OperationsPlanItem'; appliedResultId = item.id;
    }

    const advisory = await prisma.advisory.create({
      data: {
        scenarioId, kpiId: kpi.key, module: kpi.module, sourceRuleKey: `rule.${kpi.key}`,
        text: detail.whatIsHappening,
        whatIsHappening: detail.whatIsHappening, whyItMatters: detail.whyItMatters,
        actions: detail.actions as never, expectedEffect: detail.expectedEffect,
        confidence: detail.confidence.toUpperCase() as never, severity: detail.severity.toUpperCase() as never,
        appliedByUserId: req.authUser!.id, appliedAt: new Date(),
        appliedResultType, appliedResultId,
      },
    });
    await prisma.auditLog.create({
      data: { userId: req.authUser!.id, action: 'advisory.apply', entityType: 'Advisory', entityId: advisory.id, metadata: { kpiKey: kpi.key, appliedResultType, appliedResultId } },
    });

    reply.send({ id: advisory.id, applied: true, appliedResultType, appliedResultId });
  });
}

const ADVISORY_SOURCE = 'rule-based advisory engine, simulated';
