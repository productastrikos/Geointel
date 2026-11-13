import type { FastifyInstance } from 'fastify';
import { hazardModeSchema, messageCreateSchema, messageAckSchema, planBuilderRequestSchema } from '@shared';
import { prisma } from '../../db.js';
import { authenticate } from '../../plugins/auth.js';
import { requireRole, CAPABILITIES } from '../../plugins/rbac.js';
import { resolveScenarioId } from '../../lib/scenarioRepo.js';
import { broadcast } from '../../plugins/websocket.js';
import { suggestPlan } from './planBuilder.js';
import { getEngine } from '../../simulation/engine.js';

export async function operationsRoutes(app: FastifyInstance) {
  app.get('/messages', { preHandler: authenticate }, async (req, reply) => {
    const query = req.query as Record<string, string>;
    const hazard = hazardModeSchema.safeParse(query.scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
      return;
    }
    const scenarioId = await resolveScenarioId(hazard.data);
    const rows = await prisma.message.findMany({ where: { channel: { scenarioId: scenarioId ?? '' } }, orderBy: { sentAt: 'asc' } });
    reply.send(rows.map((m) => ({ id: m.id, channelId: m.channelId, time: m.sentAt.toISOString(), from: m.fromLabel, text: m.text, ack: m.ack })));
  });

  app.post('/messages', { preHandler: [authenticate, requireRole(CAPABILITIES.sendMessage)] }, async (req, reply) => {
    const body = messageCreateSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid message.' });
      return;
    }
    const channel = await prisma.channel.findUnique({ where: { id: body.data.channelId }, include: { scenario: true } });
    if (!channel) {
      reply.code(404).send({ error: 'not_found', message: 'Channel not found.' });
      return;
    }
    const user = await prisma.user.findUnique({ where: { id: req.authUser!.id }, include: { agency: true } });
    const fromLabel = user?.agency?.name ?? user?.name ?? 'Operator';
    const hazardWire = channel.scenario.hazard.toLowerCase() as 'cyclone' | 'flood' | 'landslide' | 'seismic';
    // The sim clock's own current time, not real wall-clock `now()` (brief follow-up §1) — otherwise
    // a message sent while the engine is still early in its compressed timeline would read as sent
    // "later" than the scenario's own current moment.
    const engine = getEngine(hazardWire);
    const message = await prisma.message.create({
      data: { channelId: channel.id, fromLabel, fromUserId: req.authUser!.id, text: body.data.text, sentAt: engine ? new Date(engine.state.at) : undefined },
    });
    const payload = { id: message.id, channelId: message.channelId, time: message.sentAt.toISOString(), from: message.fromLabel, text: message.text, ack: message.ack };
    broadcast(hazardWire, 'message.new', payload);

    reply.code(201).send(payload);
  });

  app.post('/messages/:id/ack', { preHandler: [authenticate, requireRole(CAPABILITIES.ackMessage)] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = messageAckSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: 'Invalid ack value.' });
      return;
    }
    const message = await prisma.message.update({ where: { id }, data: { ack: body.data.ack } });
    reply.send({ id: message.id, ack: message.ack });
  });

  app.post('/plans', { preHandler: [authenticate, requireRole(CAPABILITIES.buildPlan)] }, async (req, reply) => {
    const body = planBuilderRequestSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid plan request.' });
      return;
    }
    const suggestion = await suggestPlan(body.data.scenarioHazard, body.data.need, [body.data.targetLat, body.data.targetLng]);
    if (!suggestion) {
      reply.code(404).send({ error: 'not_found', message: 'No available asset matches that need right now.' });
      return;
    }
    await prisma.auditLog.create({
      data: { userId: req.authUser!.id, action: 'plan.suggest', entityType: 'Asset', entityId: suggestion.assetId, metadata: { need: body.data.need, distanceKm: suggestion.distanceKm } },
    });
    reply.send(suggestion);
  });
}
