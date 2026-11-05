import type { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { env } from '../config.js';

/** Registers helmet, cors and rate-limit together — the app's one security boundary. */
export async function registerSecurity(app: FastifyInstance) {
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, { origin: env.corsOrigin, credentials: true, exposedHeaders: ['Content-Disposition', 'X-Export-Id'] });
  await app.register(rateLimit, { max: env.rateLimitMax, timeWindow: env.rateLimitWindow });
}
