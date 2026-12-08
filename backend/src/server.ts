import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { closePool, getPool } from './db/pool.js';
import { logger } from './utils/logger.js';

async function bootstrap(): Promise<void> {
  const env = getEnv();
  // Initialize PostgreSQL pool (migrations are intentionally run manually via `npm run migrate`)
  getPool();

  const app = createApp(env);

  const server = app.listen(env.PORT, env.HOST, () => {
    logger.info('Tokfxe backend server started', {
      host: env.HOST,
      port: env.PORT,
      nodeEnv: env.NODE_ENV,
      databaseName: env.POSTGRES_DB,
    });
  });

  let isShuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    logger.info('Shutting down Tokfxe backend server', { signal });
    server.close(async () => {
      await closePool();
      logger.info('Tokfxe backend shutdown complete');
      process.exit(0);
    });

    setTimeout(() => {
      logger.warn('Forced shutdown after timeout');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

bootstrap().catch((err) => {
  logger.error('Failed to start Tokfxe backend server', { error: err });
  process.exit(1);
});
