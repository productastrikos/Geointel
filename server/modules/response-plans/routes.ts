import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import {
  responsePlanCreateSchema, responsePlanDecisionSchema, hazardModeSchema, planOwnerAgency, agencyMatchesOwner,
  type HazardMode, type ResponsePlanApproval, type ResponsePlanActor,
} from '@shared';
import { prisma } from '../../db.js';
import { authenticate } from '../../plugins/auth.js';
import { requireRole, CAPABILITIES } from '../../plugins/rbac.js';
import { broadcast } from '../../plugins/websocket.js';

/**
 * AI-assisted response plans need an authority's authorisation of the MODE (helicopter, boat, bus…)
 * before they run. Every plan is stored `pending` and pushed live to every connected client; it only
 * becomes `approved` (and so only starts executing) when a Commander/Admin authorises it — confirming
 * the proposed mode or switching to another. A Commander/Admin who proposed it authorises it themselves.
 *
 * Held in memory like the rest of the live scenario state — an unanswered request lapses after
 * PENDING_TTL_MS so a stale ask never nags the Commander forever; every decision is also audit-logged.
 */
const PENDING_TTL_MS = 30 * 60 * 1000;
const MAX_PER_HAZARD = 50;
const ACTIVE_WINDOW_MS = 10 * 60 * 1000;
const plans = new Map<HazardMode, ResponsePlanApproval[]>();

const APPROVER_ROLES = CAPABILITIES.approveAssistanceRequest;

function listFor(hazard: HazardMode): ResponsePlanApproval[] {
  const now = Date.now();
  const rows = plans.get(hazard) ?? [];
  for (const p of rows) {
    if ((p.status === 'pending' || p.status === 'authorised') && now - Date.parse(p.requestedAt) > PENDING_TTL_MS) p.status = 'expired';
  }
  return rows;
}

async function actorFor(userId: string, role: ResponsePlanActor['role']): Promise<ResponsePlanActor> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, agency: { select: { name: true } } } });
  return { id: userId, name: u?.name ?? userId, role, agency: u?.agency?.name ?? null };
}

export async function responsePlanRoutes(app: FastifyInstance) {
  // One hazard's plans, newest first.
  app.get('/', { preHandler: authenticate }, async (req, reply) => {
    const hazard = hazardModeSchema.safeParse((req.query as Record<string, string>).scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard is required.' });
      return;
    }
    reply.send([...listFor(hazard.data)].reverse());
  });

  // Every hazard's still-pending plans — what a Commander's notification reads, so a request raised
  // against a hazard they are not currently viewing still reaches them.
  app.get('/pending', { preHandler: [authenticate, requireRole(APPROVER_ROLES)] }, async (_req, reply) => {
    const out: ResponsePlanApproval[] = [];
    for (const hazard of hazardModeSchema.options) out.push(...listFor(hazard).filter((p) => p.status === 'pending'));
    out.sort((a, b) => Date.parse(a.requestedAt) - Date.parse(b.requestedAt));
    reply.send(out);
  });

  // Every hazard's plans that are still worth following — waiting for a decision, or authorised in the
  // last 10 minutes. Any signed-in user may read it; the client shows each person only the plans they
  // are concerned with (Admin, Commander, the proposer, the agencies named in the plan).
  app.get('/active', { preHandler: authenticate }, async (_req, reply) => {
    const cutoff = Date.now() - ACTIVE_WINDOW_MS;
    const out: ResponsePlanApproval[] = [];
    for (const hazard of hazardModeSchema.options) {
      out.push(...listFor(hazard).filter((p) => p.status === 'pending' || p.status === 'authorised' || (p.status === 'approved' && Date.parse(p.acceptedAt ?? p.decidedAt ?? p.requestedAt) >= cutoff)));
    }
    out.sort((a, b) => Date.parse(b.requestedAt) - Date.parse(a.requestedAt));
    reply.send(out);
  });

  // Propose a plan — Agency Officer and above.
  app.post('/', { preHandler: [authenticate, requireRole(CAPABILITIES.createAssistanceRequest)] }, async (req, reply) => {
    const body = responsePlanCreateSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid body.' });
      return;
    }
    const user = req.authUser!;
    const requestedBy = await actorFor(user.id, user.role);
    const now = new Date().toISOString();

    const plan: ResponsePlanApproval = {
      id: `PLN-${randomUUID().slice(0, 8).toUpperCase()}`,
      hazard: body.data.scenarioHazard,
      routeId: body.data.routeId, routeLabel: body.data.routeLabel, routeVia: body.data.routeVia,
      etaH: body.data.etaH, trigger: body.data.trigger, agencies: body.data.agencies,
      requestedBy, requestedAt: now,
      // Every plan waits for an authority to authorise the mode (helicopter / boat / bus…) — even one
      // proposed by a Commander or Admin, who then confirm it themselves in the next step.
      status: 'pending',
      ownerAgency: planOwnerAgency(body.data.routeId),
    };
    const rows = plans.get(plan.hazard) ?? [];
    rows.push(plan);
    if (rows.length > MAX_PER_HAZARD) rows.splice(0, rows.length - MAX_PER_HAZARD);
    plans.set(plan.hazard, rows);

    await prisma.auditLog.create({
      data: { userId: user.id, action: 'response_plan.request', entityType: 'ResponsePlan', entityId: plan.id, metadata: { hazard: plan.hazard, route: plan.routeLabel } },
    });
    broadcast(plan.hazard, 'plan.updated', plan);
    reply.code(201).send(plan);
  });

  // Decide — Commander / Admin only. Only a still-pending plan can be decided, and only once.
  app.post('/:id/decision', { preHandler: [authenticate, requireRole(APPROVER_ROLES)] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = responsePlanDecisionSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid body.' });
      return;
    }
    const plan = listFor(body.data.scenarioHazard).find((p) => p.id === id);
    if (!plan) {
      reply.code(404).send({ error: 'not_found', message: 'Response plan not found.' });
      return;
    }
    if (plan.status !== 'pending') {
      reply.code(409).send({ error: 'conflict', message: `This plan was already ${plan.status}.` });
      return;
    }
    const user = req.authUser!;
    plan.status = body.data.decision === 'approve' ? 'authorised' : 'rejected';
    // The authority authorises a mode — normally the one proposed, but they may switch it.
    if (body.data.decision === 'approve' && body.data.routeId && body.data.routeId !== plan.routeId) {
      plan.proposedRouteLabel = plan.routeLabel;
      plan.routeId = body.data.routeId;
      plan.routeLabel = body.data.routeLabel ?? plan.routeLabel;
      plan.routeVia = body.data.routeVia ?? plan.routeVia;
      plan.etaH = body.data.etaH ?? plan.etaH;
      plan.ownerAgency = planOwnerAgency(plan.routeId);
    }
    plan.decidedBy = await actorFor(user.id, user.role);
    plan.decidedAt = new Date().toISOString();
    if (plan.decidedBy.id === plan.requestedBy.id) plan.selfAuthorised = true;
    if (body.data.note) plan.note = body.data.note;

    await prisma.auditLog.create({
      data: { userId: user.id, action: `response_plan.${plan.status}`, entityType: 'ResponsePlan', entityId: plan.id, metadata: { hazard: plan.hazard, route: plan.routeLabel, proposedRoute: plan.proposedRouteLabel, note: body.data.note } },
    });
    broadcast(plan.hazard, 'plan.updated', plan);
    reply.send(plan);
  });

  // Accept the tasking — the officer of the agency that operates the chosen mode (or an Admin). Until then the
  // plan stays `authorised` (shown as pending to everyone); this is the moment execution starts.
  app.post('/:id/accept', { preHandler: [authenticate, requireRole(['admin', 'agency_officer'])] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const hazard = hazardModeSchema.safeParse((req.body as Record<string, string> | undefined)?.scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard is required.' });
      return;
    }
    const plan = listFor(hazard.data).find((p) => p.id === id);
    if (!plan) {
      reply.code(404).send({ error: 'not_found', message: 'Response plan not found.' });
      return;
    }
    if (plan.status !== 'authorised') {
      reply.code(409).send({ error: 'conflict', message: plan.status === 'pending' ? 'A Commander must authorise the mode first.' : `This plan was already ${plan.status}.` });
      return;
    }
    const user = req.authUser!;
    const actor = await actorFor(user.id, user.role);
    if (user.role !== 'admin' && !agencyMatchesOwner(actor.agency, plan.ownerAgency ?? 'NDRF')) {
      reply.code(403).send({ error: 'forbidden', message: `Only the ${plan.ownerAgency ?? 'NDRF'} officer can accept this tasking.` });
      return;
    }
    plan.status = 'approved';
    plan.acceptedBy = actor;
    plan.acceptedAt = new Date().toISOString();
    await prisma.auditLog.create({
      data: { userId: user.id, action: 'response_plan.accepted', entityType: 'ResponsePlan', entityId: plan.id, metadata: { hazard: plan.hazard, route: plan.routeLabel, ownerAgency: plan.ownerAgency } },
    });
    broadcast(plan.hazard, 'plan.updated', plan);
    reply.send(plan);
  });
}

/** Test hook — the plan list is process-wide in-memory state. */
export function resetResponsePlansForTests() { plans.clear(); }
