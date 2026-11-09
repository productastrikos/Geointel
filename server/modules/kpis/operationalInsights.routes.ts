import type { FastifyInstance } from 'fastify';
import { operationalInsightQuerySchema } from '@shared';
import { queryOperationalInsights } from '@simulation';
import { authenticate } from '../../plugins/auth.js';
import { ensureEngine } from '../../simulation/engine.js';

export async function operationalInsightRoutes(app: FastifyInstance) {
  // Sortable, searchable, filterable rows for a table KPI — GET /operational-insights?scenarioHazard=&kind=&search=&district=&status=&sortBy=&sortDir=
  // Rows come straight off the live simulation state via `queryOperationalInsights`, which is also
  // what the matching KPI card's count is computed from (deriveOperationalInsights) — so a row count
  // here can never drift from the number on its card. The browser's own static-mode fallback (no
  // server to call) uses this exact same function locally — see src/api/queries.ts.
  app.get('/', { preHandler: authenticate }, async (req, reply) => {
    const q = operationalInsightQuerySchema.safeParse(req.query);
    if (!q.success) {
      reply.code(400).send({ error: 'validation_error', message: q.error.issues[0]?.message ?? 'Invalid query.' });
      return;
    }
    const engine = await ensureEngine(q.data.scenarioHazard);
    if (!engine) {
      reply.code(404).send({ error: 'not_found', message: 'Scenario not found.' });
      return;
    }
    reply.send(queryOperationalInsights(engine.state, q.data.kind, q.data));
  });
}
