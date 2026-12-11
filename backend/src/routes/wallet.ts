import { Router } from 'express';
import type { Auth } from 'firebase-admin/auth';
import { z } from 'zod';
import { getPool } from '../db/pool.js';
import { requireAuth, type AuthenticatedUser } from '../middleware/requireAuth.js';

const giftSchema = z.object({
  giftId: z.enum(['gift-rose', 'gift-neon-heart', 'gift-crown', 'gift-car', 'gift-falcon', 'gift-rocket']),
  receiverUid: z.string().trim().min(1).max(128),
  idempotencyKey: z.string().uuid(),
});

const GIFTS = {
  'gift-rose': { name: 'وردة حمراء', coins: 1 },
  'gift-neon-heart': { name: 'قلب نيون مشع', coins: 10 },
  'gift-crown': { name: 'تاج الملوك الفخم', coins: 99 },
  'gift-car': { name: 'سيارة سوبركار نيون', coins: 499 },
  'gift-falcon': { name: 'صقر العرب الذهبي', coins: 999 },
  'gift-rocket': { name: 'صاروخ فضائي خارق', coins: 1999 },
} as const;

function authenticatedUser(res: import('express').Response): AuthenticatedUser {
  return res.locals.authUser as AuthenticatedUser;
}

export function createWalletRouter(auth: Auth): Router {
  const router = Router();
  router.use(requireAuth(auth));

  router.get('/', async (_req, res) => {
    try {
      const user = authenticatedUser(res);
      const pool = getPool();
      await pool.query(
        `INSERT INTO wallet_accounts (user_id)
         SELECT id FROM users WHERE firebase_uid = $1
         ON CONFLICT (user_id) DO NOTHING`,
        [user.uid],
      );
      const result = await pool.query(
        `SELECT wa.coin_balance, wa.diamonds_earned
         FROM wallet_accounts wa
         JOIN users u ON u.id = wa.user_id
         WHERE u.firebase_uid = $1`,
        [user.uid],
      );
      if (!result.rowCount) {
        res.status(409).json({ error: { code: 'WALLET_NOT_READY', message: 'الحساب غير مسجل في قاعدة بيانات Tokfxe بعد.' } });
        return;
      }
      res.json({
        coinBalance: String(result.rows[0].coin_balance),
        diamondsEarned: String(result.rows[0].diamonds_earned),
        currency: 'coins',
      });
    } catch {
      res.status(500).json({ error: { code: 'WALLET_UNAVAILABLE', message: 'تعذر تحميل المحفظة.' } });
    }
  });

  router.get('/transactions', async (req, res) => {
    const requestedLimit = Math.trunc(Number(req.query.limit) || 20);
    const requestedOffset = Math.trunc(Number(req.query.offset) || 0);
    const limit = Math.min(Math.max(requestedLimit, 1), 100);
    const offset = Math.max(requestedOffset, 0);
    try {
      const user = authenticatedUser(res);
      const result = await getPool().query(
        `SELECT wt.id, wt.transaction_type AS type, wt.currency, wt.amount,
                wt.description, wt.reference_id, wt.created_at
         FROM wallet_transactions wt
         JOIN users u ON u.id = wt.user_id
         WHERE u.firebase_uid = $1
         ORDER BY wt.created_at DESC, wt.id DESC
         LIMIT $2 OFFSET $3`,
        [user.uid, limit, offset],
      );
      res.json({ transactions: result.rows });
    } catch {
      res.status(500).json({ error: { code: 'WALLET_HISTORY_UNAVAILABLE', message: 'تعذر تحميل سجل المحفظة.' } });
    }
  });

  router.post('/gifts', async (req, res) => {
    const parsed = giftSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'INVALID_GIFT', message: 'بيانات الهدية غير صحيحة.' } });
      return;
    }

    const sender = authenticatedUser(res);
    const { giftId, receiverUid, idempotencyKey } = parsed.data;
    if (sender.uid === receiverUid) {
      res.status(400).json({ error: { code: 'SELF_GIFT_NOT_ALLOWED', message: 'لا يمكنك إرسال هدية إلى نفسك.' } });
      return;
    }

    const gift = GIFTS[giftId];
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');

      const users = await client.query(
        `SELECT id, firebase_uid FROM users
         WHERE firebase_uid = ANY($1::varchar[])
         ORDER BY id FOR UPDATE`,
        [[sender.uid, receiverUid]],
      );
      const senderRow = users.rows.find((row) => row.firebase_uid === sender.uid);
      const receiverRow = users.rows.find((row) => row.firebase_uid === receiverUid);
      if (!senderRow || !receiverRow) {
        await client.query('ROLLBACK');
        res.status(409).json({ error: { code: 'USER_NOT_SYNCED', message: 'يجب مزامنة حسابَي المرسل والمستلم مع خادم Tokfxe أولاً.' } });
        return;
      }

      const existing = await client.query(
        'SELECT id FROM wallet_transactions WHERE user_id = $1 AND idempotency_key = $2',
        [senderRow.id, idempotencyKey],
      );
      if (existing.rowCount) {
        const account = await client.query(
          'SELECT coin_balance FROM wallet_accounts WHERE user_id = $1',
          [senderRow.id],
        );
        await client.query('COMMIT');
        res.json({ sent: true, duplicate: true, coinBalance: String(account.rows[0]?.coin_balance ?? 0) });
        return;
      }

      await client.query(
        'INSERT INTO wallet_accounts (user_id) VALUES ($1), ($2) ON CONFLICT (user_id) DO NOTHING',
        [senderRow.id, receiverRow.id],
      );
      const debit = await client.query(
        `UPDATE wallet_accounts
         SET coin_balance = coin_balance - $1, updated_at = NOW()
         WHERE user_id = $2 AND coin_balance >= $1
         RETURNING coin_balance`,
        [gift.coins, senderRow.id],
      );
      if (!debit.rowCount) {
        await client.query('ROLLBACK');
        res.status(409).json({ error: { code: 'INSUFFICIENT_COINS', message: 'رصيد العملات غير كافٍ.' } });
        return;
      }

      await client.query(
        `UPDATE wallet_accounts
         SET diamonds_earned = diamonds_earned + $1, updated_at = NOW()
         WHERE user_id = $2`,
        [gift.coins, receiverRow.id],
      );

      await client.query(
        `INSERT INTO wallet_transactions
          (user_id, counterparty_user_id, transaction_type, currency, amount, description, reference_id, idempotency_key)
         VALUES ($1, $2, 'sent_gift', 'coins', $3, $4, $5, $6),
                ($2, $1, 'received_gift', 'diamonds', $3, $4, $5, NULL)`,
        [
          senderRow.id,
          receiverRow.id,
          -gift.coins,
          `إرسال هدية ${gift.name}`,
          giftId,
          idempotencyKey,
        ],
      );

      await client.query('COMMIT');
      res.status(201).json({
        sent: true,
        giftId,
        coinsSpent: gift.coins,
        diamondsEarnedByReceiver: gift.coins,
        coinBalance: String(debit.rows[0].coin_balance),
      });
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      res.status(500).json({ error: { code: 'GIFT_SEND_FAILED', message: 'تعذر تسجيل الهدية. لم يتم تأكيد الخصم.' } });
    } finally {
      client.release();
    }
  });

  return router;
}
