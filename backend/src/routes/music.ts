import { rateLimit } from 'express-rate-limit';
import { Router } from 'express';
import type { Auth } from 'firebase-admin/auth';
import { z } from 'zod';
import { requireAuth } from '../middleware/requireAuth.js';

const searchSchema = z.object({
  q: z.string().trim().min(2).max(100),
  page: z.coerce.number().int().min(1).max(20).default(1),
});

type OpenverseAudio = {
  id: string;
  title: string;
  url: string;
  foreign_landing_url: string;
  creator: string | null;
  creator_url: string | null;
  license: string;
  license_version: string | null;
  license_url: string;
  attribution: string;
  duration: number | null;
  filesize: number | null;
  filetype: string | null;
};

const ALLOWED_LICENSES = new Set(['cc0', 'pdm', 'by']);
const OPENVERSE_API = 'https://api.openverse.org/v1/audio/';

const responseCache = new Map<string, { expiresAt: number; payload: { tracks: unknown[]; total: number; page: number } }>();

// express-rate-limit is used directly here so automated security analysis can
// verify that the authenticated Openverse search endpoint is rate limited.
const musicSearchRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 20,
  keyGenerator: (_req, res) => (res.locals.authUser as { uid: string }).uid,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: { code: 'RATE_LIMITED', message: 'تجاوزت عدد الطلبات المسموح. حاول مجدداً بعد قليل.' },
    });
  },
});

export function createMusicRouter(auth: Auth): Router {
  const router = Router();
  router.use(requireAuth(auth));
  router.get('/search', musicSearchRateLimit, async (req, res) => {
    const parsed = searchSchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: 'اكتب كلمتين على الأقل للبحث عن الموسيقى.' });
      return;
    }

    try {
      const cacheKey = `${parsed.data.q.toLowerCase()}:${parsed.data.page}`;
      const cached = responseCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.setHeader('Cache-Control', 'private, max-age=60');
        res.json(cached.payload);
        return;
      }

      const url = new URL(OPENVERSE_API);
      url.searchParams.set('q', parsed.data.q);
      url.searchParams.set('page', String(parsed.data.page));
      url.searchParams.set('page_size', '20');
      url.searchParams.set('license', 'cc0,pdm,by');
      url.searchParams.set('mature', 'false');

      const response = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'TokFxe/1.0 (open music discovery)' },
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) {
        res.status(502).json({ error: 'مصدر الموسيقى المفتوحة غير متاح حالياً.' });
        return;
      }

      const payload = await response.json() as { results?: OpenverseAudio[]; result_count?: number };
      const tracks = (payload.results ?? [])
        .filter((track) => ALLOWED_LICENSES.has(String(track.license).toLowerCase()))
        .filter((track) => /^https:\/\//i.test(track.url) && /^https:\/\//i.test(track.foreign_landing_url))
        .map((track) => ({
          id: track.id,
          title: track.title,
          audioUrl: track.url,
          sourceUrl: track.foreign_landing_url,
          artist: track.creator || 'فنان مستقل',
          artistUrl: track.creator_url,
          license: track.license.toUpperCase(),
          licenseVersion: track.license_version,
          licenseUrl: track.license_url,
          attribution: track.attribution,
          duration: track.duration,
          filetype: track.filetype,
          licenseReviewRequired: true,
        }));

      const result = { tracks, total: payload.result_count ?? tracks.length, page: parsed.data.page };
      if (responseCache.size >= 500) {
        const oldestKey = responseCache.keys().next().value;
        if (oldestKey) responseCache.delete(oldestKey);
      }
      responseCache.set(cacheKey, { expiresAt: Date.now() + 5 * 60_000, payload: result });
      res.setHeader('Cache-Control', 'private, max-age=60');
      res.json(result);
    } catch (error) {
      res.status(502).json({ error: 'تعذر الاتصال بمكتبة الموسيقى المفتوحة.' });
    }
  });

  return router;
}
