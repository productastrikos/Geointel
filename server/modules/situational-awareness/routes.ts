import type { FastifyInstance } from 'fastify';
import { hazardModeSchema } from '@shared';
import { getScenarioData } from '../../lib/scenarioRepo.js';
import { prisma } from '../../db.js';
import { authenticate } from '../../plugins/auth.js';

export async function scenarioRoutes(app: FastifyInstance) {
  app.get('/', { preHandler: authenticate }, async (_req, reply) => {
    const rows = await prisma.scenario.findMany({ select: { hazard: true, title: true, region: true } });
    reply.send(rows.map((r) => ({ hazard: r.hazard.toLowerCase(), title: r.title, region: r.region })));
  });

  app.get('/:hazard', { preHandler: authenticate }, async (req, reply) => {
    const parsed = hazardModeSchema.safeParse((req.params as { hazard: string }).hazard);
    if (!parsed.success) {
      reply.code(400).send({ error: 'validation_error', message: 'Unknown hazard mode.' });
      return;
    }
    const data = await getScenarioData(parsed.data);
    if (!data) {
      reply.code(404).send({ error: 'not_found', message: 'Scenario not seeded yet.' });
      return;
    }
    reply.send(data);
  });

  app.get('/:hazard/map-layers', { preHandler: authenticate }, async (req, reply) => {
    const parsed = hazardModeSchema.safeParse((req.params as { hazard: string }).hazard);
    if (!parsed.success) {
      reply.code(400).send({ error: 'validation_error', message: 'Unknown hazard mode.' });
      return;
    }
    const data = await getScenarioData(parsed.data);
    if (!data) {
      reply.code(404).send({ error: 'not_found', message: 'Scenario not seeded yet.' });
      return;
    }

    const toPoint = (pos: [number, number]) => ({ type: 'Point', coordinates: [pos[1], pos[0]] });
    const toLine = (path: [number, number][]) => ({ type: 'LineString', coordinates: path.map(([lat, lng]) => [lng, lat]) });

    reply.send({
      type: 'FeatureCollection',
      features: [
        ...data.sensors.map((s) => ({ type: 'Feature', geometry: toPoint(s.pos), properties: { layer: 'sensor', ...s, pos: undefined } })),
        ...data.settlements.map((s) => ({ type: 'Feature', geometry: toPoint(s.pos), properties: { layer: 'settlement', ...s, pos: undefined } })),
        ...data.infraPoints.map((s) => ({ type: 'Feature', geometry: toPoint(s.pos), properties: { layer: 'infrastructure', ...s, pos: undefined } })),
        ...data.roads.map((r) => ({ type: 'Feature', geometry: toLine(r.path), properties: { layer: 'road', id: r.id, name: r.name, status: r.status } })),
        ...data.assets.map((a) => ({ type: 'Feature', geometry: toPoint(a.pos), properties: { layer: 'asset', ...a, pos: undefined } })),
        ...data.ndrfTeams.map((t) => ({ type: 'Feature', geometry: toPoint(t.pos), properties: { layer: 'ndrf_team', ...t, pos: undefined } })),
      ],
      footprint: data.footprint,
    });
  });
}
