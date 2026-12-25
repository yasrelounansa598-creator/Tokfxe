import crypto from 'node:crypto';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { AppEnv } from './config/env.js';
import { initializeFirebaseAdmin } from './config/firebase.js';
import { checkDatabaseHealth } from './db/pool.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requireAuth, type AuthenticatedUser } from './middleware/requireAuth.js';
import { authPreAuthRateLimitOptions } from './middleware/authPreAuthRateLimit.js';
import { createHealthRouter, type HealthDependencies } from './routes/health.js';
import { createLiveRouter } from './routes/live.js';
import { createWalletRouter } from './routes/wallet.js';
import { createManualPaymentsRouter } from './routes/manualPayments.js';
import { createUsersRouter } from './routes/users.js';
import { createMediaRouter } from './routes/media.js';
import { createFollowsRouter } from './routes/follows.js';
import { createLiveReplayWebhookRouter } from './routes/liveReplayWebhook.js';
import { logger } from './utils/logger.js';

export interface AppDependencies {
  health?: HealthDependencies;
}

export function createApp(
  env: Pick<AppEnv, 'CORS_ORIGINS'> & { FIREBASE_PROJECT_ID: string; CLOUDINARY_CLOUD_NAME?: string; CLOUDINARY_API_KEY?: string; CLOUDINARY_API_SECRET?: string; CLOUDINARY_UPLOAD_PRESET_VIDEO?: string; CLOUDINARY_UPLOAD_PRESET_IMAGE?: string; CLOUDINARY_UPLOAD_PRESET_AUDIO?: string },
  deps: AppDependencies = {}
): Express {
  const app = express();
  const firebaseAuth = initializeFirebaseAdmin(env.FIREBASE_PROJECT_ID);
  const authMeRateLimit = rateLimit({
    windowMs: 60_000,
    limit: 60,
    keyGenerator: (_req, res) => (res.locals.authUser as AuthenticatedUser).uid,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });

  app.disable('x-powered-by');
  // The API is published only on loopback and reached through the Nginx container.
  // Keep proxy trust disabled: client-supplied forwarding headers must never set req.ip.
  app.set('trust proxy', false);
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
  app.use(
    '/api/live/webhook',
    express.raw({ type: 'application/webhook+json', limit: '1mb' }),
    createLiveReplayWebhookRouter(),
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

  app.get(
    '/api/auth/me',
    rateLimit(authPreAuthRateLimitOptions()),
    requireAuth(firebaseAuth),
    authMeRateLimit,
    (_req, res) => {
      res.json({ authenticated: true, user: res.locals.authUser });
    },
  );
  app.post(
    '/api/auth/sessions/revoke',
    rateLimit(authPreAuthRateLimitOptions()),
    requireAuth(firebaseAuth),
    authMeRateLimit,
    async (_req, res) => {
      const user = res.locals.authUser as AuthenticatedUser;
      try {
        await firebaseAuth.revokeRefreshTokens(user.uid);
        res.json({ revoked: true, message: 'تم إلغاء جلسات الحساب. سيتم تسجيل خروج هذا الجهاز أيضاً.' });
      } catch (error) {
        logger.error('Firebase session revocation failed', { uid: user.uid, error });
        res.status(503).json({ error: { code: 'SESSION_REVOCATION_FAILED', message: 'تعذر إلغاء الجلسات حالياً. لم يتم تسجيل الخروج.' } });
      }
    },
  );
  app.use('/api/live', createLiveRouter(firebaseAuth));
  app.use('/api/users', createUsersRouter(firebaseAuth));
  // Nginx is a shared reverse-proxy IP here; the router also applies a
  // stricter per-authenticated-user limit, so keep this coarse IP ceiling higher.
  app.use(
    '/api/media',
    rateLimit({
      windowMs: 60_000,
      limit: 600,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    }),
  );
  app.use('/api/media', createMediaRouter(firebaseAuth, {
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    apiSecret: env.CLOUDINARY_API_SECRET,
    videoPreset: env.CLOUDINARY_UPLOAD_PRESET_VIDEO,
    imagePreset: env.CLOUDINARY_UPLOAD_PRESET_IMAGE,
    audioPreset: env.CLOUDINARY_UPLOAD_PRESET_AUDIO,
  }));
  app.use('/api/follows', createFollowsRouter(firebaseAuth));
  app.use('/api/wallet', createWalletRouter(firebaseAuth));
  app.use('/api/manual-payments', createManualPaymentsRouter(firebaseAuth));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
