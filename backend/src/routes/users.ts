import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Auth } from 'firebase-admin/auth';
import { z } from 'zod';
import { getFirestore } from 'firebase-admin/firestore';
import { getPool } from '../db/pool.js';
import { requireAuth, type AuthenticatedUser } from '../middleware/requireAuth.js';
import { userRateLimit } from '../middleware/userRateLimit.js';

const syncSchema = z.object({
  username: z.string().trim().min(3).max(30).regex(/^[a-zA-Z0-9._]+$/),
  displayName: z.string().trim().min(1).max(100),
  photoURL: z.string().trim().max(2048).refine((value) => value === '' || /^https:\/\//i.test(value)).optional().default(''),
  bio: z.string().trim().max(300).optional().default(''),
  website: z.string().trim().max(255).optional().default(''),
});

function authenticatedUser(res: import('express').Response): AuthenticatedUser {
  return res.locals.authUser as AuthenticatedUser;
}

export function createUsersRouter(auth: Auth): Router {
  const router = Router();
  router.use(
    requireAuth(auth),
    rateLimit({
      windowMs: 60_000,
      limit: 30,
      keyGenerator: (_req, res) => (res.locals.authUser as AuthenticatedUser).uid,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    }),
    userRateLimit({ scope: 'user-sync', maxRequests: 30, windowMs: 60_000 }),
  );

  router.post('/sync', async (_req, res) => {
    const user = authenticatedUser(res);
    if (!user.email) {
      res.status(400).json({ error: { code: 'EMAIL_REQUIRED', message: 'يجب أن يحتوي حساب المصادقة على بريد إلكتروني.' } });
      return;
    }

    try {
      const profileSnapshot = await getFirestore().collection('users').doc(user.uid).get();
      if (!profileSnapshot.exists) {
        res.status(409).json({ error: { code: 'PROFILE_NOT_FOUND', message: 'لم نعثر على ملفك الشخصي الموثق في Firestore.' } });
        return;
      }

      const parsed = syncSchema.safeParse(profileSnapshot.data());
      if (!parsed.success) {
        res.status(409).json({ error: { code: 'INVALID_STORED_PROFILE', message: 'بيانات ملفك الشخصي في Firestore تحتاج إلى تصحيح قبل مزامنة المحفظة.' } });
        return;
      }

      const profile = parsed.data;
      const result = await getPool().query(
        `INSERT INTO users
          (firebase_uid, username, username_lowercase, display_name, email, photo_url, bio, website)
         VALUES ($1, $2, LOWER($2), $3, $4, $5, $6, $7)
         ON CONFLICT (firebase_uid) DO UPDATE SET
           username = EXCLUDED.username,
           username_lowercase = EXCLUDED.username_lowercase,
           display_name = EXCLUDED.display_name,
           email = EXCLUDED.email,
           photo_url = EXCLUDED.photo_url,
           bio = EXCLUDED.bio,
           website = EXCLUDED.website,
           updated_at = NOW()
         RETURNING id`,
        [user.uid, profile.username, profile.displayName, user.email, profile.photoURL, profile.bio, profile.website],
      );
      res.json({ synced: true, userId: String(result.rows[0].id) });
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error
        ? String(error.code)
        : '';
      if (code === '23505') {
        res.status(409).json({ error: { code: 'USERNAME_TAKEN', message: 'اسم المستخدم محجوز في قاعدة بيانات Tokfxe. اختر اسماً آخر.' } });
        return;
      }
      res.status(500).json({ error: { code: 'USER_SYNC_FAILED', message: 'تعذرت مزامنة الحساب مع خادم Tokfxe.' } });
    }
  });

  return router;
}
