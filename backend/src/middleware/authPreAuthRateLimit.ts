import { rateLimit } from 'express-rate-limit';

/**
 * This pre-authentication guard intentionally uses Express's socket-derived
 * req.ip with trust proxy disabled. In the supported Docker deployment, all
 * requests pass through the loopback-published API and Nginx proxy, so they
 * share one bucket. Keep that bucket deliberately high and count only failed
 * authentication responses; the authenticated UID limiter below the Firebase
 * verifier remains the effective per-user limit.
 *
 * Never enable trust proxy globally or consume X-Forwarded-For/X-Real-IP here:
 * callers must not be able to choose their own pre-authentication bucket.
 */
export function createAuthPreAuthRateLimit(limit = 10_000) {
  return rateLimit({
    windowMs: 60_000,
    limit,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  });
}
