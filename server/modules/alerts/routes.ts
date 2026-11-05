import type { FastifyInstance } from 'fastify';
import {
  alertListQuerySchema, alertActionSchema, alertAssignSchema, alertResolveSchema, alertSnoozeSchema, alertApplyActionSchema,
} from '@shared';
import { prisma } from '../../db.js';
import { authenticate } from '../../plugins/auth.js';
import { requireRole, CAPABILITIES } from '../../plugins/rbac.js';
import { broadcast } from '../../plugins/websocket.js';
import {
  ensureEngine, acknowledgeAlertInEngine, assignAlertInEngine, escalateAlertInEngine, resolveAlertInEngine,
  snoozeAlertInEngine, applyAlertActionInEngine,
} from '../../simulation/engine.js';

/**
 * Alerts are real, stateful entities the simulation engine itself owns (`simulation/alerts.ts`) — the
 * same WsEventType recipe `task.updated`/`message.new` already use: mutate engine state, write the
 * audit log, broadcast `alert.updated` immediately so every open tab reflects the change the same tick.
 */
export async function alertRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: authenticate }, async (req, reply) => {
    const q = alertListQuerySchema.safeParse(req.query);
    if (!q.success) {
      reply.code(400).send({ error: 'validation_error', message: q.error.issues[0]?.message ?? 'Invalid query.' });
      return;
    }
    const engine = await ensureEngine(q.data.scenarioHazard);
    if (!engine) {
      reply.code(404).send({ error: 'not_found', message: 'Scenario not found.' });
      return;
    }
    let rows = engine.state.alerts;
    if (q.data.severity) rows = rows.filter((a) => a.severity === q.data.severity);
    if (q.data.module) rows = rows.filter((a) => a.module === q.data.module);
    if (q.data.status) rows = rows.filter((a) => a.status === q.data.status);
    if (q.data.agency) rows = rows.filter((a) => a.assignedAgency === q.data.agency);
    reply.send(rows);
  });

  app.get('/:id', { preHandler: authenticate }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const q = alertActionSchema.safeParse(req.query);
    if (!q.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
      return;
    }
    const engine = await ensureEngine(q.data.scenarioHazard);
    const alert = engine?.state.alerts.find((a) => a.id === id);
    if (!alert) {
      reply.code(404).send({ error: 'not_found', message: 'Alert not found.' });
      return;
    }
    reply.send(alert);
  });

  app.post('/:id/acknowledge', { preHandler: [authenticate, requireRole(CAPABILITIES.manageAlerts)] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = alertActionSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard is required.' });
      return;
    }
    const user = await prisma.user.findUnique({ where: { id: req.authUser!.id }, select: { email: true } });
    const alert = acknowledgeAlertInEngine(body.data.scenarioHazard, id, user?.email ?? req.authUser!.id);
    if (!alert) {
      reply.code(404).send({ error: 'not_found', message: 'Alert not found.' });
      return;
    }
    await prisma.auditLog.create({ data: { userId: req.authUser!.id, action: 'alert.acknowledge', entityType: 'Alert', entityId: id } });
    broadcast(body.data.scenarioHazard, 'alert.updated', alert);
    reply.send(alert);
  });

  app.post('/:id/assign', { preHandler: [authenticate, requireRole(CAPABILITIES.manageAlerts)] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = alertAssignSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid body.' });
      return;
    }
    const alert = assignAlertInEngine(body.data.scenarioHazard, id, body.data.agency);
    if (!alert) {
      reply.code(404).send({ error: 'not_found', message: 'Alert not found.' });
      return;
    }
    await prisma.auditLog.create({ data: { userId: req.authUser!.id, action: 'alert.assign', entityType: 'Alert', entityId: id, metadata: { agency: body.data.agency } } });
    broadcast(body.data.scenarioHazard, 'alert.updated', alert);
    reply.send(alert);
  });

  app.post('/:id/escalate', { preHandler: [authenticate, requireRole(CAPABILITIES.manageAlerts)] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = alertActionSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard is required.' });
      return;
    }
    const alert = escalateAlertInEngine(body.data.scenarioHazard, id);
    if (!alert) {
      reply.code(404).send({ error: 'not_found', message: 'Alert not found.' });
      return;
    }
    await prisma.auditLog.create({ data: { userId: req.authUser!.id, action: 'alert.escalate', entityType: 'Alert', entityId: id, metadata: { severity: alert.severity } } });
    broadcast(body.data.scenarioHazard, 'alert.updated', alert);
    reply.send(alert);
  });

  app.post('/:id/resolve', { preHandler: [authenticate, requireRole(CAPABILITIES.manageAlerts)] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = alertResolveSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid body.' });
      return;
    }
    const alert = resolveAlertInEngine(body.data.scenarioHazard, id, body.data.note);
    if (!alert) {
      reply.code(404).send({ error: 'not_found', message: 'Alert not found.' });
      return;
    }
    await prisma.auditLog.create({ data: { userId: req.authUser!.id, action: 'alert.resolve', entityType: 'Alert', entityId: id, metadata: { note: body.data.note } } });
    broadcast(body.data.scenarioHazard, 'alert.updated', alert);
    reply.send(alert);
  });

  // The banner/overview's dismiss (X) — snoozes, not resolves; it comes back if it worsens or a new
  // Critical alert appears (see simulation/alerts.ts's advanceAlerts).
  app.post('/:id/snooze', { preHandler: authenticate }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = alertSnoozeSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid body.' });
      return;
    }
    const alert = snoozeAlertInEngine(body.data.scenarioHazard, id, body.data.minutes);
    if (!alert) {
      reply.code(404).send({ error: 'not_found', message: 'Alert not found.' });
      return;
    }
    broadcast(body.data.scenarioHazard, 'alert.updated', alert);
    reply.send(alert);
  });

  // The drill-down's recommended-action "Apply" button — creates a real task in the simulation, not just a toast.
  app.post('/:id/apply', { preHandler: [authenticate, requireRole(CAPABILITIES.manageAlerts)] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = alertApplyActionSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid body.' });
      return;
    }
    const task = applyAlertActionInEngine(body.data.scenarioHazard, id, body.data.actionText, body.data.ownerAgency);
    if (!task) {
      reply.code(404).send({ error: 'not_found', message: 'Alert not found.' });
      return;
    }
    await prisma.auditLog.create({ data: { userId: req.authUser!.id, action: 'alert.apply_action', entityType: 'Alert', entityId: id, metadata: { actionText: body.data.actionText, ownerAgency: body.data.ownerAgency } } });
    const engine = await ensureEngine(body.data.scenarioHazard);
    const alert = engine?.state.alerts.find((a) => a.id === id);
    if (alert) broadcast(body.data.scenarioHazard, 'alert.updated', alert);
    reply.send({ task, alert });
  });
}
