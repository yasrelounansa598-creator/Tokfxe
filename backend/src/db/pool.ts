import { Pool } from 'pg';
import { getEnv } from '../config/env.js';
import { logger } from '../utils/logger.js';

let poolInstance: Pool | null = null;

export function getPool(): Pool {
  if (!poolInstance) {
    const env = getEnv();
    poolInstance = new Pool({
      connectionString: env.DATABASE_URL,
      max: 15,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });

    poolInstance.on('error', (err) => {
      logger.error('Unexpected PostgreSQL idle client error', { error: err });
    });
  }

  return poolInstance;
}

export async function checkDatabaseHealth(): Promise<{
  connected: boolean;
  latencyMs: number;
  error?: string;
}> {
  const start = performance.now();
  try {
    const pool = getPool();
    await pool.query('SELECT 1');
    const latencyMs = Math.round((performance.now() - start) * 100) / 100;
    return { connected: true, latencyMs };
  } catch (err) {
    const latencyMs = Math.round((performance.now() - start) * 100) / 100;
    logger.error('PostgreSQL health check failed', { error: err });
    return {
      connected: false,
      latencyMs,
      error: 'Database connection unavailable',
    };
  }
}

export async function closePool(): Promise<void> {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
}
