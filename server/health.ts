import type { FastifyInstance } from 'fastify';
import { initDb } from './db.js';

export async function healthRoutes(app: FastifyInstance) {
  app.get('/health', async () => ({ status: 'ok' }));

  // Ready once the in-memory store has been seeded.
  app.get('/ready', async (_req, reply) => {
    try {
      await initDb();
      return { status: 'ready' };
    } catch {
      reply.code(503);
      return { status: 'not_ready' };
    }
  });
}
