import type { FastifyInstance } from 'fastify';
import {
  assistanceRequestListQuerySchema, assistanceRequestCreateSchema, assistanceRequestActionSchema,
  assistanceDemoRejectedPathSchema,
} from '@shared';
import { prisma } from '../../db.js';
import { authenticate } from '../../plugins/auth.js';
import { requireRole, CAPABILITIES } from '../../plugins/rbac.js';
import { broadcast } from '../../plugins/websocket.js';
import {
  ensureEngine, createAssistanceRequestInEngine, approveAssistanceRequestInEngine, requestNextAlternativeInEngine,
  demoShowRejectedPathInEngine,
} from '../../simulation/engine.js';

/**
 * Assistance requests are real, stateful entities the simulation engine owns (`simulation/assistance.ts`)
 * — same recipe as alerts: mutate engine state, write the audit log, broadcast `assistance.updated`
 * immediately so every open tab (and every module reading the one shared incident/request) reflects the
 * change the same tick, never a second DB-backed copy to keep in sync.
 */
export async function assistanceRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: authenticate }, async (req, reply) => {
    const q = assistanceRequestListQuerySchema.safeParse(req.query);
    if (!q.success) {
      reply.code(400).send({ error: 'validation_error', message: q.error.issues[0]?.message ?? 'Invalid query.' });
      return;
    }
    const engine = await ensureEngine(q.data.scenarioHazard);
    if (!engine) {
      reply.code(404).send({ error: 'not_found', message: 'Scenario not found.' });
      return;
    }
    let rows = engine.state.assistanceRequests;
    if (q.data.incidentId) rows = rows.filter((r) => r.incidentId === q.data.incidentId);
    if (q.data.status) rows = rows.filter((r) => r.status === q.data.status);
    reply.send(rows);
  });

  // Raise a request — Agency Officer and above. The form passes only what it actually let the
  // requester edit; the route comparison itself is always built fresh, server-side, from live state.
  app.post('/', { preHandler: [authenticate, requireRole(CAPABILITIES.createAssistanceRequest)] }, async (req, reply) => {
    const body = assistanceRequestCreateSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid body.' });
      return;
    }
    const request = createAssistanceRequestInEngine(
      body.data.scenarioHazard, body.data.incidentId, body.data.assistanceType, body.data.reason, body.data.priority,
      body.data.requestingAgency, req.authUser!.role,
    );
    if (!request) {
      reply.code(404).send({ error: 'not_found', message: 'Incident or assistance type not found.' });
      return;
    }
    await prisma.auditLog.create({
      data: { userId: req.authUser!.id, action: 'assistance_request.create', entityType: 'AssistanceRequest', entityId: request.id, metadata: { incidentId: body.data.incidentId, assistanceType: body.data.assistanceType } },
    });
    broadcast(body.data.scenarioHazard, 'assistance.updated', request);
    reply.code(201).send(request);
  });

  // Approve — Commander and above only.
  app.post('/:id/approve', { preHandler: [authenticate, requireRole(CAPABILITIES.approveAssistanceRequest)] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = assistanceRequestActionSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard is required.' });
      return;
    }
    const user = await prisma.user.findUnique({ where: { id: req.authUser!.id }, select: { name: true } });
    const request = approveAssistanceRequestInEngine(body.data.scenarioHazard, id, user?.name ?? req.authUser!.id);
    if (!request) {
      reply.code(404).send({ error: 'not_found', message: 'Assistance request not found.' });
      return;
    }
    await prisma.auditLog.create({ data: { userId: req.authUser!.id, action: 'assistance_request.approve', entityType: 'AssistanceRequest', entityId: id, metadata: { outcome: request.status } } });
    broadcast(body.data.scenarioHazard, 'assistance.updated', request);
    reply.send(request);
  });

  // The tracker's "suggest the next alternative" action, after a Rejected/Unavailable outcome —
  // raising the alternative is itself a new request, so it takes the same role as creating one.
  app.post('/:id/alternative', { preHandler: [authenticate, requireRole(CAPABILITIES.createAssistanceRequest)] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = assistanceRequestActionSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard is required.' });
      return;
    }
    const request = requestNextAlternativeInEngine(body.data.scenarioHazard, id);
    if (!request) {
      reply.code(404).send({ error: 'not_found', message: 'No further alternative is available for this request.' });
      return;
    }
    await prisma.auditLog.create({ data: { userId: req.authUser!.id, action: 'assistance_request.alternative', entityType: 'AssistanceRequest', entityId: request.id, metadata: { supersedes: id } } });
    broadcast(body.data.scenarioHazard, 'assistance.updated', request);
    reply.code(201).send(request);
  });

  // Demo Mode's "Show rejected-request path" button — stages a scripted Rejected request plus its
  // alternative on the chosen incident in one call, same role as raising a request.
  app.post('/demo/rejected-path', { preHandler: [authenticate, requireRole(CAPABILITIES.createAssistanceRequest)] }, async (req, reply) => {
    const body = assistanceDemoRejectedPathSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid body.' });
      return;
    }
    const result = demoShowRejectedPathInEngine(body.data.scenarioHazard, body.data.incidentId, req.authUser!.role);
    if (!result) {
      reply.code(404).send({ error: 'not_found', message: 'Incident not found.' });
      return;
    }
    await prisma.auditLog.create({
      data: { userId: req.authUser!.id, action: 'assistance_request.demo_rejected_path', entityType: 'AssistanceRequest', entityId: result.rejected.id, metadata: { incidentId: body.data.incidentId, alternativeId: result.alternative?.id } },
    });
    broadcast(body.data.scenarioHazard, 'assistance.updated', result.rejected);
    if (result.alternative) broadcast(body.data.scenarioHazard, 'assistance.updated', result.alternative);
    reply.code(201).send(result);
  });
}
