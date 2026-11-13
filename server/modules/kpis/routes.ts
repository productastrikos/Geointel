import type { FastifyInstance } from 'fastify';
import { hazardModeSchema, kpiQuerySchema, kpiModuleSchema } from '@shared';
import { deriveCoreTiles, deriveHazardHeaderTile, deriveHazardTiles, deriveDrillDown } from '@simulation';
import { getKpiInsight } from './kpiInsight.js';
import { resolveScenarioId, loadModuleKpis } from '../../lib/scenarioRepo.js';
import { authenticate } from '../../plugins/auth.js';
import { getEngine } from '../../simulation/engine.js';

const moduleToDb = {
  situational_awareness: 'SITUATIONAL_AWARENESS', resources: 'RESOURCES', ndrf: 'NDRF',
  operations: 'OPERATIONS', after_action: 'AFTER_ACTION',
} as const;

export async function kpiRoutes(app: FastifyInstance) {
  // The 5 Core tiles (brief Stage 1) — identical in label/order across every hazard, computed live
  // off the engine's own state every request, never persisted or derived from the old KPI catalog.
  app.get('/core-tiles', { preHandler: authenticate }, async (req, reply) => {
    const query = req.query as Record<string, string>;
    const hazard = hazardModeSchema.safeParse(query.scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
      return;
    }
    const engine = getEngine(hazard.data);
    reply.send(engine ? deriveCoreTiles(engine.state) : []);
  });

  // Hazard header + the 3-6 hazard-specific tiles (brief Stage 2) — also fully live off the engine.
  app.get('/hazard-tiles', { preHandler: authenticate }, async (req, reply) => {
    const query = req.query as Record<string, string>;
    const hazard = hazardModeSchema.safeParse(query.scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
      return;
    }
    const engine = getEngine(hazard.data);
    if (!engine) {
      reply.send({ header: null, tiles: [] });
      return;
    }
    reply.send({ header: deriveHazardHeaderTile(engine.state), tiles: deriveHazardTiles(engine.state) });
  });

  // A Core/hazard tile's own drill-down (brief Stage 3) — real sections computed live off the
  // engine's state, dispatched by the tile's own `drillDownKind`.
  app.get('/tile-drilldown/:kind', { preHandler: authenticate }, async (req, reply) => {
    const { kind } = req.params as { kind: string };
    const query = req.query as Record<string, string>;
    const hazard = hazardModeSchema.safeParse(query.scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
      return;
    }
    const engine = getEngine(hazard.data);
    const content = engine ? deriveDrillDown(engine.state, kind) : undefined;
    if (!content) {
      reply.code(404).send({ error: 'not_found', message: 'No drill-down for this tile.' });
      return;
    }
    reply.send(content);
  });

  // Card-row for one module, e.g. GET /kpis?scenarioHazard=flood&module=resources
  app.get('/', { preHandler: authenticate }, async (req, reply) => {
    const query = req.query as Record<string, string>;
    const hazard = hazardModeSchema.safeParse(query.scenarioHazard);
    const mod = kpiModuleSchema.safeParse(query.module);
    if (!hazard.success || !mod.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard and module query params are required.' });
      return;
    }
    const scenarioId = await resolveScenarioId(hazard.data);
    if (!scenarioId) {
      reply.code(404).send({ error: 'not_found', message: 'Scenario not found.' });
      return;
    }
    reply.send(await loadModuleKpis(scenarioId, moduleToDb[mod.data], hazard.data));
  });

  app.get('/:id', { preHandler: authenticate }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const query = req.query as Record<string, string>;
    const hazard = hazardModeSchema.safeParse(query.scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
      return;
    }
    const q = kpiQuerySchema.safeParse(query);
    if (!q.success) {
      reply.code(400).send({ error: 'validation_error', message: q.error.issues[0]?.message ?? 'Invalid query.' });
      return;
    }
    const insight = await getKpiInsight(hazard.data, id, q.data.horizon, q.data.district, q.data.forecast, q.data.compare);
    if (!insight) {
      reply.code(404).send({ error: 'not_found', message: 'KPI not found for this scenario.' });
      return;
    }
    reply.send(insight);
  });
}
