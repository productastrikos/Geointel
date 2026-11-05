import type { FastifyInstance } from 'fastify';
import { hazardModeSchema } from '@shared';
import { prisma } from '../../db.js';
import { authenticate } from '../../plugins/auth.js';
import { resolveScenarioId } from '../../lib/scenarioRepo.js';
import { ensureEngine } from '../../simulation/engine.js';
import { deriveReliefGapPoints } from '@simulation';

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

  /**
   * Real geo heat layer: each relief camp as a point weighted by its unmet-need share, for a Leaflet
   * heat overlay — now read live off the simulation engine's state via `deriveReliefGapPoints`, which
   * groups camps to their real nearest district by distance instead of the old fragile name-substring
   * match against `ReliefDistribution.district` (the "id mismatch" — `campId` was never populated at
   * seed time, so that join always fell back to string guessing).
   */
  app.get('/gaps', { preHandler: authenticate }, async (req, reply) => {
    const hazard = hazardModeSchema.safeParse((req.query as Record<string, string>).scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
      return;
    }
    const engine = await ensureEngine(hazard.data);
    if (!engine) {
      reply.code(404).send({ error: 'not_found', message: 'Scenario not found.' });
      return;
    }
    reply.send({ points: deriveReliefGapPoints(engine.state) });
  });
}
