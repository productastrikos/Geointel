import type { FastifyInstance } from 'fastify';
import { hazardModeSchema } from '@shared';
import { prisma } from '../../db.js';
import { authenticate } from '../../plugins/auth.js';
import { resolveScenarioId } from '../../lib/scenarioRepo.js';
import { Prisma } from '@prisma/client';
import { latLngSelect, rowToLatLng } from '../../lib/geo.js';

async function hazardScenarioId(query: Record<string, string>, reply: import('fastify').FastifyReply) {
  const hazard = hazardModeSchema.safeParse(query.scenarioHazard);
  if (!hazard.success) {
    reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
    return null;
  }
  return resolveScenarioId(hazard.data);
}

export async function reliefRoutes(app: FastifyInstance) {
  app.get('/distributions', { preHandler: authenticate }, async (req, reply) => {
    const scenarioId = await hazardScenarioId(req.query as Record<string, string>, reply);
    if (scenarioId === null) return;
    const rows = await prisma.reliefDistribution.findMany({ where: { scenarioId } });
    reply.send(rows.map((r) => ({
      district: r.district, familiesIdentified: r.familiesIdentified, familiesReached: r.familiesReached,
      gapSeverity: r.gapSeverity.toLowerCase(),
    })));
  });

  /** Real geo heat layer: each relief camp as a point weighted by its unmet-need share, for a Leaflet heat overlay. */
  app.get('/gaps', { preHandler: authenticate }, async (req, reply) => {
    const scenarioId = await hazardScenarioId(req.query as Record<string, string>, reply);
    if (scenarioId === null) return;

    const camps = await prisma.$queryRaw<Array<{ id: string; name: string; capacity: number | null; occupancy: number | null; lat: number; lng: number }>>(
      Prisma.sql`SELECT id, name, capacity, occupancy, ${latLngSelect('pos')} FROM "ReliefCamp" WHERE "scenarioId" = ${scenarioId}`,
    );
    const distributions = await prisma.reliefDistribution.findMany({ where: { scenarioId } });
    const severityWeight: Record<string, number> = { LOW: 0.25, MEDIUM: 0.5, HIGH: 0.75, CRITICAL: 1 };

    const points = camps.map((c) => {
      const match = distributions.find((d) => c.name.toLowerCase().includes(d.district.toLowerCase()) || d.district.toLowerCase().includes(c.name.toLowerCase().split(' ')[0] ?? ''));
      const weight = match ? severityWeight[match.gapSeverity] ?? 0.4 : (c.occupancy ?? 40) / 100;
      return { id: c.id, name: c.name, pos: rowToLatLng(c), weight, occupancy: c.occupancy, capacity: c.capacity };
    });
    reply.send({ points });
  });
}
