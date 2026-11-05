import type { FastifyInstance } from 'fastify';
import { operationalInsightQuerySchema } from '@shared';
import { deriveOperationalInsights } from '@simulation';
import { authenticate } from '../../plugins/auth.js';
import { ensureEngine } from '../../simulation/engine.js';

export async function operationalInsightRoutes(app: FastifyInstance) {
  // Sortable, searchable, filterable rows for a table KPI — GET /operational-insights?scenarioHazard=&kind=&search=&district=&status=&sortBy=&sortDir=
  // Rows come straight off the live simulation state via `deriveOperationalInsights`, which is also
  // what the matching KPI card's count is computed from — so a row count here can never drift from
  // the number on its card (see simulation/insightRows.ts).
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

    const rows = deriveOperationalInsights(engine.state)[q.data.kind] ?? [];
    let result = rows;

    if (q.data.district) result = result.filter((r) => r.district === q.data.district);
    if (q.data.status) result = result.filter((r) => r.status === q.data.status);
    if (q.data.search) {
      const needle = q.data.search.toLowerCase();
      result = result.filter((r) =>
        r.title.toLowerCase().includes(needle) ||
        Object.values(r.fields).some((v) => String(v).toLowerCase().includes(needle)),
      );
    }
    if (q.data.sortBy) {
      const key = q.data.sortBy;
      const dir = q.data.sortDir === 'desc' ? -1 : 1;
      result = [...result].sort((a, b) => {
        const av = key === 'title' || key === 'status' || key === 'district' ? (a as never)[key] ?? '' : a.fields[key] ?? '';
        const bv = key === 'title' || key === 'status' || key === 'district' ? (b as never)[key] ?? '' : b.fields[key] ?? '';
        return String(av).localeCompare(String(bv), undefined, { numeric: true }) * dir;
      });
    }

    const columns = rows.length > 0 ? Object.keys(rows[0].fields) : [];
    reply.send({ kind: q.data.kind, columns, rows: result });
  });
}
