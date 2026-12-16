import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Auth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { requireAuth, type AuthenticatedUser } from '../middleware/requireAuth.js';

const userIdSchema = z.string().trim().min(1).max(128).refine(
  (value) => !value.includes('/'),
  'معرّف الحساب غير صالح.'
);

const actionSchema = z.object({
  action: z.enum(['follow', 'unfollow', 'accept', 'reject', 'removeFollower']),
  targetUserId: userIdSchema.optional(),
  followerId: userIdSchema.optional(),
});

function currentUser(res: import('express').Response): AuthenticatedUser {
  return res.locals.authUser as AuthenticatedUser;
}

function counter(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function createFollowsRouter(auth: Auth): Router {
  const router = Router();
  router.use(requireAuth(auth));

  const followActionLimiter = rateLimit({
    windowMs: 60_000,
    limit: 30,
    keyGenerator: (_req, res) => (res.locals.authUser as AuthenticatedUser).uid,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      error: {
        code: 'FOLLOW_RATE_LIMITED',
        message: 'تجاوزت عدد عمليات المتابعة المسموح بها. حاول بعد دقيقة.',
      },
    },
  });

  router.post('/', followActionLimiter, async (req, res) => {
    const parsed = actionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'INVALID_FOLLOW_ACTION', message: 'بيانات عملية المتابعة غير صحيحة.' } });
      return;
    }

    const actor = currentUser(res).uid;
    const { action, targetUserId, followerId } = parsed.data;
    const otherUserId = action === 'follow' || action === 'unfollow' ? targetUserId : followerId;

    if (!otherUserId || actor === otherUserId) {
      res.status(400).json({ error: { code: 'INVALID_FOLLOW_TARGET', message: 'لا يمكن تنفيذ العملية على هذا الحساب.' } });
      return;
    }

    try {
      const firestore = getFirestore();
      const relationshipRef = firestore.collection('follows').doc(
        action === 'follow' || action === 'unfollow'
          ? `${actor}_${otherUserId}`
          : `${otherUserId}_${actor}`
      );
      const actorRef = firestore.collection('users').doc(actor);
      const otherRef = firestore.collection('users').doc(otherUserId);

      const result = await firestore.runTransaction(async (transaction) => {
        const relationship = await transaction.get(relationshipRef);

        if (action === 'follow') {
          const [target, follower] = await Promise.all([
            transaction.get(otherRef),
            transaction.get(actorRef),
          ]);
          if (!target.exists || !follower.exists) {
            throw new FollowActionError('PROFILE_NOT_FOUND', 'لم يتم العثور على أحد الحسابين.');
          }
          if (relationship.exists) {
            const existingStatus = relationship.get('status');
            if (existingStatus === 'active') {
              return { status: 'following' as const, message: 'أنت تتابع هذا الحساب بالفعل.' };
            }
            if (existingStatus === 'pending') {
              return { status: 'requested' as const, message: 'طلب المتابعة معلق بالفعل.' };
            }
          }

          const isPrivate = target.get('isPrivate') === true;
          transaction.set(relationshipRef, {
            id: relationshipRef.id,
            followerId: actor,
            followingId: otherUserId,
            status: isPrivate ? 'pending' : 'active',
            createdAt: new Date().toISOString(),
          });
          if (!isPrivate) {
            transaction.update(actorRef, { followingCount: FieldValue.increment(1) });
            transaction.update(otherRef, { followersCount: FieldValue.increment(1) });
          }
          return isPrivate
            ? { status: 'requested' as const, message: 'تم إرسال طلب المتابعة بنجاح.' }
            : { status: 'following' as const, message: 'تمت المتابعة بنجاح.' };
        }

        if (!relationship.exists) {
          return { status: 'none' as const, message: 'لا توجد متابعة أو طلب متابعة.' };
        }

        const data = relationship.data()!;
        if (action === 'unfollow') {
          if (data.followerId !== actor || data.followingId !== otherUserId) {
            throw new FollowActionError('FORBIDDEN', 'غير مسموح بإلغاء هذه المتابعة.');
          }
          if (data.status === 'active') {
            const [actorProfile, targetProfile] = await Promise.all([
              transaction.get(actorRef),
              transaction.get(otherRef),
            ]);
            transaction.update(actorRef, {
              followingCount: Math.max(0, counter(actorProfile.get('followingCount')) - 1),
            });
            transaction.update(otherRef, {
              followersCount: Math.max(0, counter(targetProfile.get('followersCount')) - 1),
            });
          }
          transaction.delete(relationshipRef);
          return { status: 'none' as const, message: 'تم إلغاء المتابعة بنجاح.' };
        }

        if (action === 'accept' || action === 'reject') {
          if (data.followingId !== actor || data.followerId !== otherUserId) {
            throw new FollowActionError('FORBIDDEN', 'غير مسموح بإدارة طلب المتابعة هذا.');
          }
          if (data.status !== 'pending') {
            return { status: data.status === 'active' ? 'following' as const : 'none' as const, message: 'الطلب لم يعد معلقاً.' };
          }
          if (action === 'reject') {
            transaction.delete(relationshipRef);
            return { status: 'none' as const, message: 'تم رفض طلب المتابعة.' };
          }
          const [followerProfile, targetProfile] = await Promise.all([
            transaction.get(otherRef),
            transaction.get(actorRef),
          ]);
          if (!followerProfile.exists || !targetProfile.exists) {
            throw new FollowActionError('PROFILE_NOT_FOUND', 'لم يتم العثور على أحد الحسابين.');
          }
          transaction.update(relationshipRef, { status: 'active' });
          transaction.update(otherRef, { followingCount: FieldValue.increment(1) });
          transaction.update(actorRef, { followersCount: FieldValue.increment(1) });
          return { status: 'following' as const, message: 'تم قبول طلب المتابعة.' };
        }

        if (action === 'removeFollower') {
          if (data.followingId !== actor || data.followerId !== otherUserId) {
            throw new FollowActionError('FORBIDDEN', 'غير مسموح بإزالة هذا المتابع.');
          }
          if (data.status === 'active') {
            const [followerProfile, targetProfile] = await Promise.all([
              transaction.get(otherRef),
              transaction.get(actorRef),
            ]);
            transaction.update(otherRef, {
              followingCount: Math.max(0, counter(followerProfile.get('followingCount')) - 1),
            });
            transaction.update(actorRef, {
              followersCount: Math.max(0, counter(targetProfile.get('followersCount')) - 1),
            });
          }
          transaction.delete(relationshipRef);
          return { status: 'none' as const, message: 'تمت إزالة المتابع.' };
        }

        return { status: 'none' as const, message: 'لم يتم تنفيذ أي تغيير.' };
      });

      res.json(result);
    } catch (error) {
      if (error instanceof FollowActionError) {
        res.status(error.code === 'FORBIDDEN' ? 403 : 404).json({
          error: { code: error.code, message: error.message },
        });
        return;
      }
      res.status(500).json({
        error: { code: 'FOLLOW_ACTION_FAILED', message: 'تعذر تنفيذ عملية المتابعة حالياً.' },
      });
    }
  });

  return router;
}

class FollowActionError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'FollowActionError';
  }
}
