import type { FastifyInstance } from 'fastify';
import { hazardModeSchema } from '@shared';
import { prisma } from '../../db.js';
import { authenticate } from '../../plugins/auth.js';
import { resolveScenarioId } from '../../lib/scenarioRepo.js';
import { readLinkCheckStatus, resolveLinkStatus } from '../../seed/linkCheckStatus.js';
import { readLinkManualOverrides } from '../../seed/linkManualOverrides.js';

export async function sourceRoutes(app: FastifyInstance) {
  // The Sources panel — global sources plus this scenario's hazard-specific primary sources.
  app.get('/', { preHandler: authenticate }, async (req, reply) => {
    const query = req.query as Record<string, string>;
    const hazard = hazardModeSchema.safeParse(query.scenarioHazard);
    if (!hazard.success) {
      reply.code(400).send({ error: 'validation_error', message: 'scenarioHazard query param is required.' });
      return;
    }
    const scenarioId = await resolveScenarioId(hazard.data);
    const rows = await prisma.source.findMany({
      where: { OR: [{ scenarioId: null }, { scenarioId: scenarioId ?? undefined }] },
      orderBy: { sortOrder: 'asc' },
    });
    const linkStatus = readLinkCheckStatus();
    const manualOverrides = readLinkManualOverrides();
    reply.send(rows.map((s) => {
      const resolved = s.externalUrl ? resolveLinkStatus(linkStatus[s.externalUrl], manualOverrides[s.externalUrl]) : {};
      return {
        id: s.id, name: s.name, provides: s.provides, provenance: s.provenance.toLowerCase(),
        externalUrl: s.externalUrl ?? undefined, verified: s.verified,
        // Same fixed notice everywhere (brief: show licence on the Sources page) — this platform has
        // no externally-licensed feed, so there is nothing per-source to vary.
        licence: 'Exercise dataset — synthetic, for training use only. No external licence applies.',
        ...resolved,
      };
    }));
  });
}
