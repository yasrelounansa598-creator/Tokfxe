import crypto from 'node:crypto';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { AppEnv } from './config/env.js';
import { checkDatabaseHealth } from './db/pool.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createHealthRouter, type HealthDependencies } from './routes/health.js';
import { logger } from './utils/logger.js';

export interface AppDependencies {
  health?: HealthDependencies;
}

export function createApp(env: Pick<AppEnv, 'CORS_ORIGINS'>, deps: AppDependencies = {}): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.CORS_ORIGINS.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.use((req, res, next) => {
    const requestId = crypto.randomUUID();
    res.locals.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    const start = performance.now();
    res.on('finish', () => {
      const durationMs = Math.round((performance.now() - start) * 100) / 100;
      logger.info('HTTP request completed', {
        requestId,
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        durationMs,
      });
    });

    next();
  });

  app.use(createHealthRouter(deps.health ?? { checkDatabaseHealth }));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
