import type { FastifyInstance } from 'fastify';
import { hazardModeSchema } from '@shared';
import { buildAreaBrief, responseCycleCounts } from '@simulation';
import type { AreaBriefEntityType } from '@simulation';
import { authenticate } from '../../plugins/auth.js';
import { getEngine } from '../../simulation/engine.js';

const ENTITY_TYPES: AreaBriefEntityType[] = ['village', 'camp', 'hospital', 'road', 'asset', 'camera'];

/** Phase 3 sub-item 1/2 — the generic "click any map object" brief, and the Response Cycle bar's
 * stage counts. Both read-only: `buildAreaBrief`/`responseCycleCounts` never mutate engine state,
 * same convention as `/kpis/tile-drilldown` above them. */
export async function areaBriefRoutes(app: FastifyInstance) {
  app.get('/:entityType/:entityId', { preHandler: authenticate }, async (req, reply) => {
    const { entityType, entityId } = req.params as { entityType: string; entityId: string };
    const query = req.query as Record<string, string>;
    const hazard = hazardModeSchema.safeParse(query.scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
      return;
    }
    if (!ENTITY_TYPES.includes(entityType as AreaBriefEntityType)) {
      reply.code(400).send({ error: 'validation_error', message: `entityType must be one of ${ENTITY_TYPES.join(', ')}.` });
      return;
    }
    const engine = getEngine(hazard.data);
    const brief = engine ? buildAreaBrief(engine.state, entityType as AreaBriefEntityType, entityId) : undefined;
    if (!brief) {
      reply.code(404).send({ error: 'not_found', message: 'No area brief for this entity.' });
      return;
    }
    reply.send(brief);
  });

  app.get('/response-cycle', { preHandler: authenticate }, async (req, reply) => {
    const query = req.query as Record<string, string>;
    const hazard = hazardModeSchema.safeParse(query.scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
      return;
    }
    const engine = getEngine(hazard.data);
    reply.send(engine ? responseCycleCounts(engine.state) : null);
  });
}
