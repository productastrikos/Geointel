import Fastify from 'fastify';
import websocket from '@fastify/websocket';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { env } from './config.js';
import { registerSecurity } from './plugins/security.js';
import { wsRoutes } from './plugins/websocket.js';
import { authRoutes } from './modules/auth/routes.js';
import { scenarioRoutes } from './modules/situational-awareness/routes.js';
import { kpiRoutes } from './modules/kpis/routes.js';
import { assetRoutes } from './modules/resources-assets/routes.js';
import { ndrfRoutes } from './modules/ndrf/routes.js';
import { operationsRoutes } from './modules/operations-logistics/routes.js';
import { reliefRoutes } from './modules/operations-logistics/relief.routes.js';
import { afterActionRoutes } from './modules/after-action-review/routes.js';
import { advisoryRoutes } from './modules/kpis/advisories.routes.js';
import { exportRoutes } from './modules/exports/routes.js';
import { healthRoutes } from './health.js';
import { adminRoutes } from './modules/auth/admin.routes.js';
import { operationalInsightRoutes } from './modules/kpis/operationalInsights.routes.js';
import { areaBriefRoutes } from './modules/areaBrief/routes.js';
import { sourceRoutes } from './modules/kpis/sources.routes.js';
import { simulationRoutes } from './modules/simulation/routes.js';
import { alertRoutes } from './modules/alerts/routes.js';
import { assistanceRoutes } from './modules/assistance/routes.js';
import { responsePlanRoutes } from './modules/response-plans/routes.js';
import { initDb } from './db.js';

export async function buildApp() {
  await initDb(); // fill the in-memory store from the seed fixtures (no database)
  const app = Fastify({
    trustProxy: env.trustProxy,
    logger: {
      level: env.nodeEnv === 'development' ? 'info' : 'warn',
      transport: env.nodeEnv === 'development' ? { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } } : undefined,
      redact: ['req.headers.authorization', 'password', 'passwordHash', 'accessToken', 'refreshToken'],
    },
  });

  await registerSecurity(app);
  await app.register(websocket);

  await app.register(swagger, {
    openapi: {
      info: { title: 'ASTRIKOS GEOINTEL API', version: '0.2.0', description: 'Multi-hazard HADR platform API. All domain data is internal exercise data.' },
      components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    },
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  app.setErrorHandler((err, req, reply) => {
    req.log.error({ err }, 'request_error');
    const status = err.statusCode ?? 500;
    reply.code(status).send({
      error: status === 500 ? 'internal_error' : (err.code ?? 'error'),
      message: status === 500 ? 'Something went wrong.' : err.message,
    });
  });

  app.register(healthRoutes);
  app.register(authRoutes, { prefix: '/auth' });
  app.register(scenarioRoutes, { prefix: '/scenarios' });
  app.register(kpiRoutes, { prefix: '/kpis' });
  app.register(assetRoutes, { prefix: '/assets' });
  app.register(ndrfRoutes, { prefix: '/ndrf' });
  app.register(operationsRoutes, { prefix: '/operations' });
  app.register(reliefRoutes, { prefix: '/relief' });
  app.register(afterActionRoutes, { prefix: '/after-action' });
  app.register(advisoryRoutes, { prefix: '/advisories' });
  app.register(exportRoutes, { prefix: '/exports' });
  app.register(adminRoutes, { prefix: '/admin' });
  app.register(operationalInsightRoutes, { prefix: '/operational-insights' });
  app.register(sourceRoutes, { prefix: '/sources' });
  app.register(simulationRoutes, { prefix: '/simulation' });
  app.register(alertRoutes, { prefix: '/alerts' });
  app.register(assistanceRoutes, { prefix: '/assistance' });
  app.register(responsePlanRoutes, { prefix: '/response-plans' });
  app.register(areaBriefRoutes, { prefix: '/area-brief' });
  app.register(wsRoutes, { prefix: '/ws' });

  return app;
}
