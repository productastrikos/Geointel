import type { FastifyInstance } from 'fastify';
import { exportCreateSchema } from '@shared';
import { prisma } from '../../db.js';
import { authenticate } from '../../plugins/auth.js';
import { requireRole, CAPABILITIES } from '../../plugins/rbac.js';
import { resolveScenarioId } from '../../lib/scenarioRepo.js';
import { buildPdf, buildExcel, buildCsv, buildPng } from './exporters.js';

const extFor = { PDF: 'pdf', EXCEL: 'xlsx', CSV: 'csv', PNG: 'png' } as const;
const mimeFor = {
  PDF: 'application/pdf',
  EXCEL: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  CSV: 'text/csv; charset=utf-8',
  PNG: 'image/png',
} as const;

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

export async function exportRoutes(app: FastifyInstance) {
  app.post('/', { preHandler: [authenticate, requireRole(CAPABILITIES.createExport)] }, async (req, reply) => {
    const body = exportCreateSchema.safeParse(req.body);
    if (!body.success) {
      reply.code(400).send({ error: 'validation_error', message: body.error.issues[0]?.message ?? 'Invalid export request.' });
      return;
    }
    const scenarioId = body.data.scenarioHazard ? await resolveScenarioId(body.data.scenarioHazard) : null;

    const exportRow = await prisma.export.create({
      data: {
        scenarioId: scenarioId ?? undefined, requestedByUserId: req.authUser!.id,
        format: body.data.format, title: body.data.title, status: 'PENDING',
      },
    });

    try {
      const spec = { title: body.data.title, subtitle: body.data.subtitle, sections: body.data.sections };
      let buffer: Buffer | string;
      switch (body.data.format) {
        case 'PDF': buffer = await buildPdf(spec); break;
        case 'EXCEL': buffer = await buildExcel(spec); break;
        case 'CSV': buffer = buildCsv(spec); break;
        case 'PNG': buffer = await buildPng(spec); break;
      }
      const fileName = `GEOINTEL_${slug(body.data.title)}_${new Date().toISOString().slice(0, 10)}.${extFor[body.data.format]}`;
      await prisma.export.update({ where: { id: exportRow.id }, data: { status: 'READY', fileName, completedAt: new Date() } });
      await prisma.auditLog.create({ data: { userId: req.authUser!.id, action: 'export.create', entityType: 'Export', entityId: exportRow.id, metadata: { format: body.data.format } } });

      reply
        .header('Content-Type', mimeFor[body.data.format])
        .header('Content-Disposition', `attachment; filename="${fileName}"`)
        .header('X-Export-Id', exportRow.id)
        .send(buffer);
    } catch (err) {
      await prisma.export.update({ where: { id: exportRow.id }, data: { status: 'FAILED' } });
      req.log.error({ err }, 'export_failed');
      reply.code(500).send({ error: 'export_failed', message: 'Could not generate the export.' });
    }
  });

  app.get('/', { preHandler: authenticate }, async (req, reply) => {
    const user = req.authUser!;
    const where = user.role === 'admin' || user.role === 'commander' ? {} : { requestedByUserId: user.id };
    const rows = await prisma.export.findMany({ where, orderBy: { createdAt: 'desc' }, take: 50 });
    reply.send(rows.map((r) => ({ id: r.id, format: r.format, title: r.title, status: r.status, fileName: r.fileName, createdAt: r.createdAt.toISOString() })));
  });
}
