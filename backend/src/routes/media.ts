import { randomUUID } from 'node:crypto';
import { createCloudinaryUploadSignature } from '../utils/cloudinarySignature.js';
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
  videoPreset?: string;
  imagePreset?: string;
  audioPreset?: string;
}

export function createMediaRouter(auth: Auth, config: CloudinarySigningConfig): Router {
  const router = Router();
  router.use(requireAuth(auth));

  router.post(
    '/cloudinary/signature',
    rateLimit({
      windowMs: 60_000,
      limit: 20,
      keyGenerator: (_req, res) => (res.locals.authUser as AuthenticatedUser).uid,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    }),
    userRateLimit({ scope: 'media-signature', maxRequests: 20, windowMs: 60_000 }),
    (req, res) => {
    const parsed = signatureSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'INVALID_UPLOAD_REQUEST', message: 'نوع الملف المطلوب رفعه غير صالح.' } });
      return;
    }

    const uploadPreset = parsed.data.folder === 'videos'
      ? config.videoPreset
      : parsed.data.folder === 'audio' ? config.audioPreset : config.imagePreset;
    if (!config.cloudName || !config.apiKey || !config.apiSecret || !uploadPreset) {
      res.status(503).json({ error: { code: 'MEDIA_UPLOAD_NOT_CONFIGURED', message: 'رفع الوسائط الآمن غير مهيأ على الخادم.' } });
      return;
    }

    const user = res.locals.authUser as AuthenticatedUser;
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = `tokfxe/${parsed.data.folder}/${user.uid}`;
    const publicId = `media_${randomUUID()}`;
    const signature = createCloudinaryUploadSignature({
      folder,
      publicId,
      timestamp,
      uploadPreset,
      apiSecret: config.apiSecret,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      cloudName: config.cloudName,
      apiKey: config.apiKey,
      timestamp,
      signature,
      uploadPreset,
      folder,
      publicId,
    });
    },
  );

  return router;
}
