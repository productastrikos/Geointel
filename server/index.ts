import { buildApp } from './app.js';
import { env } from './config.js';
import { startAllEngines, stopAllEngines } from './simulation/engine.js';
import { prisma } from './db.js';

async function main() {
  const app = await buildApp();

  try {
    await app.listen({ port: env.port, host: env.host });
    app.log.info(`API docs at http://localhost:${env.port}/docs`);
    await startAllEngines();
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }

  const shutdown = async () => {
    stopAllEngines();
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
