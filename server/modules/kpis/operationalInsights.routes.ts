import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { operationalInsightQuerySchema } from '@shared';
import { prisma } from '../../db.js';
import { authenticate } from '../../plugins/auth.js';
import { resolveScenarioId } from '../../lib/scenarioRepo.js';
import { latLngSelect, rowToLatLng } from '../../lib/geo.js';

export async function operationalInsightRoutes(app: FastifyInstance) {
  // Sortable, searchable, filterable rows for a table KPI — GET /operational-insights?scenarioHazard=&kind=&search=&district=&status=&sortBy=&sortDir=
  app.get('/', { preHandler: authenticate }, async (req, reply) => {
    const q = operationalInsightQuerySchema.safeParse(req.query);
    if (!q.success) {
      reply.code(400).send({ error: 'validation_error', message: q.error.issues[0]?.message ?? 'Invalid query.' });
      return;
    }
    const scenarioId = await resolveScenarioId(q.data.scenarioHazard);
    if (!scenarioId) {
      reply.code(404).send({ error: 'not_found', message: 'Scenario not found.' });
      return;
    }

    const rows = await prisma.$queryRaw<Array<{ id: string; kind: string; title: string; district: string | null; status: string; severity: string | null; reportingAgency: string; lastUpdatedAt: Date; fields: unknown; lat: number | null; lng: number | null }>>(
      Prisma.sql`SELECT id, kind, title, district, status, severity, "reportingAgency", "lastUpdatedAt", fields, ${latLngSelect('pos')}
        FROM "OperationalInsightRow" WHERE "scenarioId" = ${scenarioId} AND kind = ${q.data.kind}`,
    );

    let result = rows.map((r) => ({
      id: r.id, kind: r.kind, title: r.title, district: r.district ?? undefined, status: r.status,
      severity: (r.severity ?? undefined) as never, reportingAgency: r.reportingAgency,
      lastUpdatedAt: r.lastUpdatedAt.toISOString(), pos: r.lat != null && r.lng != null ? rowToLatLng({ lat: r.lat, lng: r.lng }) : undefined,
      fields: r.fields as Record<string, string | number>,
    }));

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
      result.sort((a, b) => {
        const av = key === 'title' || key === 'status' || key === 'district' ? (a as never)[key] ?? '' : a.fields[key] ?? '';
        const bv = key === 'title' || key === 'status' || key === 'district' ? (b as never)[key] ?? '' : b.fields[key] ?? '';
        return String(av).localeCompare(String(bv), undefined, { numeric: true }) * dir;
      });
    }

    const columns = rows.length > 0 ? Object.keys(rows[0].fields as object) : [];
    reply.send({ kind: q.data.kind, columns, rows: result });
  });
}
