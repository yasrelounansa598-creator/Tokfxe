import { Router } from 'express';
import { checkDatabaseHealth } from '../db/pool.js';

export interface HealthDependencies {
  checkDatabaseHealth: typeof checkDatabaseHealth;
}

export function createHealthRouter(
  deps: HealthDependencies = { checkDatabaseHealth }
): Router {
  const router = Router();

  router.get('/health', async (_req, res) => {
    const dbHealth = await deps.checkDatabaseHealth();
    const statusCode = dbHealth.connected ? 200 : 503;

    res.status(statusCode).json({
      status: dbHealth.connected ? 'ok' : 'degraded',
      service: 'tokfxe-api',
      database: {
        status: dbHealth.connected ? 'connected' : 'disconnected',
        latencyMs: dbHealth.latencyMs,
      },
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}
