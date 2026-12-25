import { createHash, randomUUID } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Auth } from 'firebase-admin/auth';
import { z } from 'zod';
import { requireAuth, type AuthenticatedUser } from '../middleware/requireAuth.js';
import { userRateLimit } from '../middleware/userRateLimit.js';

const signatureSchema = z.object({
  folder: z.enum(['videos', 'photos', 'avatars', 'audio']),
});

export interface CloudinarySigningConfig {
  cloudName?: string;
  apiKey?: string;
  apiSecret?: string;
}

export function createMediaRouter(auth: Auth, config: CloudinarySigningConfig): Router {
  const router = Router();
  router.use(
    requireAuth(auth),
    rateLimit({
      windowMs: 60_000,
      limit: 20,
      keyGenerator: (_req, res) => (res.locals.authUser as AuthenticatedUser).uid,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    }),
    userRateLimit({ scope: 'media-signature', maxRequests: 20, windowMs: 60_000 }),
  );

  router.post('/cloudinary/signature', (req, res) => {
    const parsed = signatureSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'INVALID_UPLOAD_REQUEST', message: 'نوع الملف المطلوب رفعه غير صالح.' } });
      return;
    }

    if (!config.cloudName || !config.apiKey || !config.apiSecret) {
      res.status(503).json({ error: { code: 'MEDIA_UPLOAD_NOT_CONFIGURED', message: 'رفع الوسائط الآمن غير مهيأ على الخادم.' } });
      return;
    }

    const user = res.locals.authUser as AuthenticatedUser;
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = `tokfxe/${parsed.data.folder}/${user.uid}`;
    const publicId = `media_${randomUUID()}`;
    const parameters = { folder, public_id: publicId, timestamp: String(timestamp) };
    const toSign = Object.entries(parameters)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => `${key}=${value}`)
      .join('&');
    const signature = createHash('sha1')
      .update(toSign + config.apiSecret, 'utf8')
      .digest('hex');

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      cloudName: config.cloudName,
      apiKey: config.apiKey,
      timestamp,
      signature,
      folder,
      publicId,
    });
  });

  return router;
}
