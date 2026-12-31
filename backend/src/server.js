import { buildApp } from './app.js';
import { config } from './config.js';
import { closeDatabase } from './db.js';

const app = await buildApp();

try {
  await app.listen({ host: config.bindHost, port: config.port });
  app.log.info(
    { app: config.appName, env: config.nodeEnv, host: config.bindHost, port: config.port },
    'API server started',
  );
} catch (error) {
  app.log.error({ err: error }, 'API failed to start');
  await closeDatabase();
  process.exit(1);
}

let shuttingDown = false;
async function shutdown(signal, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info({ signal }, 'Shutting down API');
  try {
    await app.close();
  } finally {
    await closeDatabase().catch(() => {});
    process.exit(exitCode);
  }
}

process.once('SIGINT', () => shutdown('SIGINT', 0));
process.once('SIGTERM', () => shutdown('SIGTERM', 0));
process.once('unhandledRejection', (reason) => {
  app.log.fatal({ err: reason }, 'Unhandled promise rejection');
  void shutdown('unhandledRejection', 1);
});
process.once('uncaughtException', (error) => {
  app.log.fatal({ err: error }, 'Uncaught exception');
  void shutdown('uncaughtException', 1);
});
