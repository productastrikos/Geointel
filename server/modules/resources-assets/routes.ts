import type { FastifyInstance } from 'fastify';
import { hazardModeSchema, assetRequestCreateSchema, assetRequestDecisionSchema } from '@shared';
import { deriveHumanitarianNeeds, SPHERE_STANDARDS } from '@simulation';
import { prisma } from '../../db.js';
import { authenticate } from '../../plugins/auth.js';
import { requireRole, CAPABILITIES } from '../../plugins/rbac.js';
import { resolveScenarioId } from '../../lib/scenarioRepo.js';
import { deployAssetInEngine, getEngine } from '../../simulation/engine.js';

const statusDbToWire: Record<string, 'Pending' | 'Approved' | 'Rejected'> = { PENDING: 'Pending', APPROVED: 'Approved', REJECTED: 'Rejected' };

export async function assetRoutes(app: FastifyInstance) {
  // Humanitarian Needs (Stage 3): live per-sector/per-location requirement, stock, gap, days of
  // cover and sufficiency status, computed straight off the engine's own state every request — no
  // separate storage, so it can never drift from what the map/KPIs/tables show for the same tick.
  app.get('/humanitarian-needs', { preHandler: authenticate }, async (req, reply) => {
    const query = req.query as Record<string, string>;
    const hazard = hazardModeSchema.safeParse(query.scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
      return;
    }
    const engine = getEngine(hazard.data);
    if (!engine) {
      reply.send({ assumptions: SPHERE_STANDARDS, needs: [] });
      return;
    }
    reply.send({ assumptions: SPHERE_STANDARDS, needs: deriveHumanitarianNeeds(engine.state) });
  });

  app.get('/requests', { preHandler: authenticate }, async (req, reply) => {
    const query = req.query as Record<string, string>;
    const hazard = hazardModeSchema.safeParse(query.scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
      return;
    }
    const scenarioId = await resolveScenarioId(hazard.data);
    if (!scenarioId) {
      reply.send([]);
      return;
    }
    const user = req.authUser!;
    const where = user.role === 'agency_officer' ? { scenarioId, requestedByUserId: user.id } : { scenarioId };
    const rows = await prisma.assetRequest.findMany({
      where, orderBy: { createdAt: 'desc' },
      include: { asset: true, requestedBy: { select: { name: true } }, decidedBy: { select: { name: true } } },
    });
    reply.send(rows.map((r) => ({
      id: r.id, category: r.category, notes: r.notes, status: statusDbToWire[r.status],
      asset: r.asset ? { id: r.asset.id, name: r.asset.name, custodian: r.asset.custodian } : null,
      requestedBy: r.requestedBy.name, decidedBy: r.decidedBy?.name ?? null,
      createdAt: r.createdAt.toISOString(), decidedAt: r.decidedAt?.toISOString() ?? null,
    })));
  });

  app.post('/requests', { preHandler: [authenticate, requireRole(CAPABILITIES.createAssetRequest)] }, async (req, reply) => {
    const body = assetRequestCreateSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid request.' });
      return;
    }
    const scenarioId = await resolveScenarioId(body.data.scenarioHazard);
    if (!scenarioId) {
      reply.code(404).send({ error: 'not_found', message: 'Scenario not found.' });
      return;
    }
    const nearest = await prisma.asset.findFirst({
      where: { scenarioId, category: { equals: body.data.category, mode: 'insensitive' }, status: 'AVAILABLE' },
    });
    const request = await prisma.assetRequest.create({
      data: {
        scenarioId, category: body.data.category, notes: body.data.notes,
        requestedByUserId: req.authUser!.id, assetId: nearest?.id,
      },
    });
    await prisma.auditLog.create({ data: { userId: req.authUser!.id, action: 'asset_request.create', entityType: 'AssetRequest', entityId: request.id } });
    reply.code(201).send({ id: request.id, status: request.status, suggestedAssetId: nearest?.id ?? null });
  });

  app.post('/requests/:id/decision', { preHandler: [authenticate, requireRole(CAPABILITIES.approveAssetRequests)] }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = assetRequestDecisionSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid request.' });
      return;
    }
    const request = await prisma.assetRequest.findUnique({ where: { id }, include: { scenario: true } });
    if (!request) {
      reply.code(404).send({ error: 'not_found', message: 'Request not found.' });
      return;
    }
    const assetId = body.data.assetId ?? request.assetId ?? undefined;
    const statusDb = body.data.decision === 'Approved' ? 'APPROVED' : 'REJECTED';
    const updated = await prisma.assetRequest.update({
      where: { id },
      data: { status: statusDb as never, decidedByUserId: req.authUser!.id, decidedAt: new Date(), assetId },
    });
    if (body.data.decision === 'Approved' && assetId) {
      await prisma.asset.update({ where: { id: assetId }, data: { status: 'EN_ROUTE' } });
      const hazardWire = request.scenario.hazard.toLowerCase() as 'cyclone' | 'flood' | 'landslide' | 'seismic';
      deployAssetInEngine(hazardWire, assetId);
    }
    await prisma.auditLog.create({
      data: { userId: req.authUser!.id, action: `asset_request.${body.data.decision.toLowerCase()}`, entityType: 'AssetRequest', entityId: id },
    });
    reply.send({ id: updated.id, status: body.data.decision });
  });
}
