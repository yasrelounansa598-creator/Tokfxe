import type { RequestHandler } from 'express';

interface RateLimitOptions {
  scope: string;
  maxRequests: number;
  windowMs: number;
}

interface WindowBucket {
  count: number;
  resetAt: number;
}

// This process-local store is deliberately bounded. For multiple API replicas,
// replace it with a shared store (for example Redis) or enforce equivalent
// limits at the trusted reverse proxy.
const buckets = new Map<string, WindowBucket>();
const MAX_BUCKETS = 20_000;

export function userRateLimit(options: RateLimitOptions): RequestHandler {
  return (_req, res, next): void => {
    const uid = (res.locals.authUser as { uid?: unknown } | undefined)?.uid;
    if (typeof uid !== 'string' || uid.length === 0) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required.' } });
      return;
    }

    const now = Date.now();
    const key = options.scope + ':' + uid;
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      if (buckets.size >= MAX_BUCKETS) {
        for (const [bucketKey, entry] of buckets) {
          if (entry.resetAt <= now) buckets.delete(bucketKey);
        }
      }

      if (buckets.size >= MAX_BUCKETS) {
        res.status(503).json({
          error: { code: 'RATE_LIMIT_CAPACITY', message: 'تعذر معالجة الطلب حالياً. حاول بعد قليل.' },
        });
        return;
      }

      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, options.maxRequests - bucket.count);
    const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));

    res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > options.maxRequests) {
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'تجاوزت عدد الطلبات المسموح. حاول مجدداً بعد قليل.' },
      });
      return;
    }

    next();
  };
}
