import type { FastifyInstance } from 'fastify';
import { hazardModeSchema, teamStatusUpdateSchema } from '@shared';
import { prisma } from '../../db.js';
import { authenticate } from '../../plugins/auth.js';
import { requireRole, CAPABILITIES, assertOwnAgencyOrElevated } from '../../plugins/rbac.js';
import { resolveScenarioId } from '../../lib/scenarioRepo.js';
import { broadcast } from '../../plugins/websocket.js';
import { setTeamStatusInEngine } from '../../simulation/engine.js';

const statusWireToDb: Record<string, string> = { Assigned: 'ASSIGNED', 'En-route': 'EN_ROUTE', 'On-site': 'ON_SITE', Completed: 'COMPLETED' };

export async function ndrfRoutes(app: FastifyInstance) {
  app.patch('/tasks/:teamId', { preHandler: [authenticate, requireRole(CAPABILITIES.updateTeamTask)] }, async (req, reply) => {
    const { teamId } = req.params as { teamId: string };
    const body = teamStatusUpdateSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid status.' });
      return;
    }
    const team = await prisma.ndrfTeam.findUnique({ where: { id: teamId }, include: { scenario: true } });
    if (!team) {
      reply.code(404).send({ error: 'not_found', message: 'Team not found.' });
      return;
    }
    if (!assertOwnAgencyOrElevated(req, team.agencyId)) {
      reply.code(403).send({ error: 'forbidden', message: 'You can only update your own agency\'s teams.' });
      return;
    }
    const dbStatus = statusWireToDb[body.data.status];
    const updated = await prisma.ndrfTeam.update({ where: { id: teamId }, data: { status: dbStatus as never } });
    await prisma.teamAssignment.create({ data: { teamId, task: team.task, status: dbStatus as never, completedAt: body.data.status === 'Completed' ? new Date() : null } });
    await prisma.auditLog.create({
      data: { userId: req.authUser!.id, action: 'ndrf_task.update', entityType: 'NdrfTeam', entityId: teamId, metadata: { from: team.status, to: dbStatus } },
    });

    const hazardWire = team.scenario.hazard.toLowerCase() as 'cyclone' | 'flood' | 'landslide' | 'seismic';
    setTeamStatusInEngine(hazardWire, teamId, body.data.status);
    broadcast(hazardWire, 'task.updated', { teamId, status: body.data.status, battalion: team.battalion });

    reply.send({ id: updated.id, status: body.data.status });
  });

  app.get('/audit', { preHandler: [authenticate, requireRole(['admin', 'commander'])] }, async (req, reply) => {
    const query = req.query as Record<string, string>;
    const hazard = hazardModeSchema.safeParse(query.scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
      return;
    }
    const scenarioId = await resolveScenarioId(hazard.data);
    const teamIds = (await prisma.ndrfTeam.findMany({ where: { scenarioId: scenarioId ?? '' }, select: { id: true } })).map((t) => t.id);
    const rows = await prisma.teamAssignment.findMany({ where: { teamId: { in: teamIds } }, orderBy: { startedAt: 'desc' }, take: 100 });
    reply.send(rows);
  });
}
