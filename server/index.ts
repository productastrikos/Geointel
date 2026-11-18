import { buildApp } from './app.js';
import { env } from './config.js';
import { startAllEngines, stopAllEngines } from './simulation/engine.js';

async function main() {
  const started = Date.now();
  const app = await buildApp(); // seeds the in-memory store (no database needed)

  try {
    await app.listen({ port: env.port, host: env.host });
    app.log.info(`API docs at http://localhost:${env.port}/docs`);
    await startAllEngines();
    app.log.info(`GEOINTEL API ready on :${env.port} (in-memory data, started in ${Date.now() - started} ms)`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }

  const shutdown = async () => {
    stopAllEngines();
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
