import { Router, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Auth } from 'firebase-admin/auth';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getPool } from '../db/pool.js';
import { requireAuth, type AuthenticatedUser } from '../middleware/requireAuth.js';
import { userRateLimit } from '../middleware/userRateLimit.js';

const submitSchema = z.object({
  senderName: z.string().trim().min(2).max(120),
  transferReference: z.string().trim().min(3).max(120),
  transferDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => { const date = new Date(value + 'T00:00:00Z'); return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value; }),
  proofUrl: z.string().url().max(2048).refine((value) => value.startsWith('https://')).optional().or(z.literal('')),
});
const settingsSchema = z.object({
  usdToDzdRate: z.number().finite().positive().max(100000),
  paymentMethodLabel: z.string().trim().min(3).max(80),
  accountHolder: z.string().trim().max(120),
  accountIdentifier: z.string().trim().max(80),
  instructions: z.string().trim().max(2000),
  enabled: z.boolean(),
}).superRefine((value, ctx) => {
  if (value.enabled && (!value.accountHolder.trim() || !value.accountIdentifier.trim())) {
    ctx.addIssue({ code: 'custom', path: ['accountIdentifier'], message: 'Payment destination is required before enabling payments.' });
  }
});
const decisionSchema = z.object({ note: z.string().trim().max(1000).optional().default('') });

function user(res: Response): AuthenticatedUser { return res.locals.authUser as AuthenticatedUser; }
async function isAdmin(auth: Auth, uid: string): Promise<boolean> {
  const record = await auth.getUser(uid);
  return record.customClaims?.admin === true;
}
function forbidden(res: Response): void {
  res.status(403).json({ error: { code: 'ADMIN_REQUIRED', message: 'هذه العملية مخصصة للإدارة.' } });
}

export function createManualPaymentsRouter(auth: Auth): Router {
  const router = Router();
  const makeExpressRateLimit = (limit: number) => rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: (_req, response) => user(response).uid,
    handler: (_req, response) => {
      response.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'تجاوزت عدد الطلبات المسموح. حاول مجدداً بعد قليل.' },
      });
    },
  });
  // This IP-based guard runs before Firebase token verification to protect the auth operation.
  // Backend is private behind the local Nginx proxy; the generous cap avoids affecting normal shared-proxy traffic.
  const preAuthRateLimit = rateLimit({
    windowMs: 60_000,
    limit: 3000,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, response) => {
      response.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'طلبات كثيرة من هذا الاتصال. حاول مجدداً بعد قليل.' },
      });
    },
  });

  const apiRateLimit = makeExpressRateLimit(120);
  const readRateLimit = makeExpressRateLimit(60);
  const orderCreateRateLimit = makeExpressRateLimit(5);
  const orderSubmitRateLimit = makeExpressRateLimit(5);
  const adminRateLimit = makeExpressRateLimit(30);

  // Keep bounded per-user limits as an additional guard for every authenticated request.
  const boundedApiRateLimit = userRateLimit({ scope: 'manual-payments-api', maxRequests: 120, windowMs: 60_000 });
  const boundedReadRateLimit = userRateLimit({ scope: 'manual-payments-read', maxRequests: 60, windowMs: 60_000 });
  const boundedOrderCreateRateLimit = userRateLimit({ scope: 'manual-payment-create', maxRequests: 5, windowMs: 60_000 });
  const boundedOrderSubmitRateLimit = userRateLimit({ scope: 'manual-payment-submit', maxRequests: 5, windowMs: 60_000 });
  const boundedAdminRateLimit = userRateLimit({ scope: 'manual-payment-admin', maxRequests: 30, windowMs: 60_000 });

  router.use(preAuthRateLimit, requireAuth(auth), apiRateLimit, boundedApiRateLimit);

  router.get('/config', readRateLimit, boundedReadRateLimit, async (_req, res) => {
    try {
      const result = await getPool().query(
        'SELECT payment_method_label,account_holder,account_identifier,instructions,enabled,usd_to_dzd_rate FROM manual_payment_settings WHERE id=1'
      );
      const setting = result.rows[0];
      if (!setting) { res.json({ enabled: false, currency: 'USD', settlementCurrency: 'DZD' }); return; }
      res.json({
        enabled: setting.enabled,
        currency: 'USD',
        settlementCurrency: 'DZD',
        usdToDzdRate: Number(setting.usd_to_dzd_rate),
        paymentMethodLabel: setting.payment_method_label,
        accountHolder: setting.account_holder,
        accountIdentifier: setting.account_identifier,
        instructions: setting.instructions,
      });
    } catch {
      res.status(500).json({ error: { code: 'PAYMENT_CONFIG_UNAVAILABLE', message: 'تعذر تحميل إعدادات الدفع.' } });
    }
  });

  router.get('/packages', readRateLimit, boundedReadRateLimit, async (_req, res) => {
    try {
      const result = await getPool().query(
        'SELECT package_id AS id,title,coins,bonus_coins AS "bonusCoins",price_usd AS "priceUSD" FROM manual_payment_packages WHERE active=TRUE ORDER BY sort_order'
      );
      res.json({ packages: result.rows.map((p) => ({ ...p, coins: Number(p.coins), bonusCoins: Number(p.bonusCoins), priceUSD: Number(p.priceUSD) })) });
    } catch {
      res.status(500).json({ error: { code: 'PACKAGES_UNAVAILABLE', message: 'تعذر تحميل باقات العملات.' } });
    }
  });

  router.post('/orders', orderCreateRateLimit, boundedOrderCreateRateLimit, async (req, res) => {
    const parsed = z.object({ packageId: z.string().trim().min(1).max(40) }).safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: { code: 'INVALID_PACKAGE', message: 'اختر باقة صالحة.' } }); return; }
    const actor = user(res);
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const account = await client.query(
        'SELECT id FROM users WHERE firebase_uid=$1 FOR UPDATE', [actor.uid]
      );
      if (!account.rowCount) {
        await client.query('ROLLBACK');
        res.status(409).json({ error: { code: 'USER_NOT_SYNCED', message: 'زامن حسابك مع الخادم أولاً.' } });
        return;
      }
      const settings = await client.query('SELECT * FROM manual_payment_settings WHERE id=1 AND enabled=TRUE FOR SHARE');
      const pack = await client.query('SELECT * FROM manual_payment_packages WHERE package_id=$1 AND active=TRUE', [parsed.data.packageId]);
      if (!settings.rowCount || !pack.rowCount) {
        await client.query('ROLLBACK');
        res.status(503).json({ error: { code: 'PAYMENTS_DISABLED', message: 'الدفع اليدوي غير متاح حالياً.' } });
        return;
      }
      const s = settings.rows[0], p = pack.rows[0];
      const amountDzd = Math.round(Number(p.price_usd) * Number(s.usd_to_dzd_rate));
      const id = randomUUID();
      const order = await client.query(
        `INSERT INTO manual_payment_orders(id,user_id,package_id,coins,bonus_coins,price_usd,usd_to_dzd_rate,amount_dzd,payment_method_label,account_holder,account_identifier,payment_instructions)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         RETURNING id,status,coins,bonus_coins AS "bonusCoins",price_usd AS "priceUSD",amount_dzd AS "amountDZD",usd_to_dzd_rate AS "usdToDzdRate",payment_method_label AS "paymentMethodLabel",account_holder AS "accountHolder",account_identifier AS "accountIdentifier",payment_instructions AS instructions,created_at`,
        [id, account.rows[0].id, p.package_id, p.coins, p.bonus_coins, p.price_usd, s.usd_to_dzd_rate, amountDzd, s.payment_method_label, s.account_holder, s.account_identifier, s.instructions]
      );
      await client.query("INSERT INTO manual_payment_audit(order_id,actor_uid,action) VALUES($1,$2,'created')", [id, actor.uid]);
      await client.query('COMMIT');
      res.status(201).json({ order: order.rows[0] });
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      res.status(500).json({ error: { code: 'ORDER_CREATE_FAILED', message: 'تعذر إنشاء طلب الدفع.' } });
    } finally { client.release(); }
  });

  router.post('/orders/:id/submit', orderSubmitRateLimit, boundedOrderSubmitRateLimit, async (req, res) => {
    const parsed = submitSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: { code: 'INVALID_TRANSFER', message: 'أدخل بيانات التحويل بشكل صحيح.' } }); return; }
    const actor = user(res);
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `UPDATE manual_payment_orders o SET status='submitted',sender_name=$1,transfer_reference=$2,
         transfer_date=$3,proof_url=NULLIF($4,''),updated_at=NOW()
         FROM users u WHERE o.id=$5 AND o.user_id=u.id AND u.firebase_uid=$6 AND o.status='pending_payment'
         RETURNING o.id,o.status,o.amount_dzd AS "amountDZD"`,
        [parsed.data.senderName, parsed.data.transferReference, parsed.data.transferDate, parsed.data.proofUrl ?? '', req.params.id, actor.uid]
      );
      if (!result.rowCount) {
        await client.query('ROLLBACK');
        res.status(409).json({ error: { code: 'ORDER_NOT_SUBMITTABLE', message: 'الطلب غير موجود أو سبق إرساله/مراجعته.' } });
        return;
      }
      await client.query("INSERT INTO manual_payment_audit(order_id,actor_uid,action) VALUES($1,$2,'submitted')", [req.params.id, actor.uid]);
      await client.query('COMMIT');
      res.json({ order: result.rows[0] });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if ((error as { code?: string }).code === '23505') {
        res.status(409).json({ error: { code: 'TRANSFER_REFERENCE_USED', message: 'رقم التحويل مستخدم في طلب آخر. تحقق من الرقم وأعد المحاولة.' } });
        return;
      }
      res.status(500).json({ error: { code: 'TRANSFER_SUBMIT_FAILED', message: 'تعذر إرسال بيانات التحويل.' } });
    } finally { client.release(); }
  });

  router.get('/orders/mine', readRateLimit, boundedReadRateLimit, async (_req, res) => {
    try {
      const result = await getPool().query(
        `SELECT o.id,o.package_id AS "packageId",o.coins,o.bonus_coins AS "bonusCoins",
         o.price_usd AS "priceUSD",o.amount_dzd AS "amountDZD",o.payment_method_label AS "paymentMethodLabel",o.account_holder AS "accountHolder",o.account_identifier AS "accountIdentifier",o.payment_instructions AS instructions,o.status,o.sender_name AS "senderName",
         o.transfer_reference AS "transferReference",o.transfer_date AS "transferDate",o.admin_note AS "adminNote",
         o.created_at AS "createdAt",o.updated_at AS "updatedAt"
         FROM manual_payment_orders o JOIN users u ON u.id=o.user_id
         WHERE u.firebase_uid=$1 ORDER BY o.created_at DESC LIMIT 50`, [user(res).uid]
      );
      res.json({ orders: result.rows });
    } catch {
      res.status(500).json({ error: { code: 'ORDERS_UNAVAILABLE', message: 'تعذر تحميل طلبات الدفع.' } });
    }
  });

  router.put('/admin/settings', adminRateLimit, boundedAdminRateLimit, async (req, res) => {
    if (!(await isAdmin(auth, user(res).uid))) { forbidden(res); return; }
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: { code: 'INVALID_SETTINGS', message: 'إعدادات الدفع غير صالحة.' } }); return; }
    const s = parsed.data;
    try {
      await getPool().query(
        `INSERT INTO manual_payment_settings(id,usd_to_dzd_rate,payment_method_label,account_holder,account_identifier,instructions,enabled,updated_by,updated_at)
         VALUES(1,$1,$2,$3,$4,$5,$6,$7,NOW())
         ON CONFLICT(id) DO UPDATE SET usd_to_dzd_rate=EXCLUDED.usd_to_dzd_rate,
         payment_method_label=EXCLUDED.payment_method_label,account_holder=EXCLUDED.account_holder,
         account_identifier=EXCLUDED.account_identifier,instructions=EXCLUDED.instructions,
         enabled=EXCLUDED.enabled,updated_by=EXCLUDED.updated_by,updated_at=NOW()`,
        [s.usdToDzdRate,s.paymentMethodLabel,s.accountHolder,s.accountIdentifier,s.instructions,s.enabled,user(res).uid]
      );
      res.json({ saved: true });
    } catch {
      res.status(500).json({ error: { code: 'SETTINGS_SAVE_FAILED', message: 'تعذر حفظ إعدادات الدفع.' } });
    }
  });

  router.get('/admin/orders', adminRateLimit, boundedAdminRateLimit, async (req, res) => {
    if (!(await isAdmin(auth, user(res).uid))) { forbidden(res); return; }
    try {
      const requestedStatus = typeof req.query.status === 'string' ? req.query.status : 'submitted';
      const status = ['submitted','pending_payment','approved','rejected','expired','all'].includes(requestedStatus) ? requestedStatus : 'submitted';
      const result = await getPool().query(
        `SELECT o.id,u.firebase_uid AS "userUid",u.username,o.package_id AS "packageId",
         o.coins,o.bonus_coins AS "bonusCoins",o.price_usd AS "priceUSD",
         o.amount_dzd AS "amountDZD",o.usd_to_dzd_rate AS "usdToDzdRate",o.status,
         o.sender_name AS "senderName",o.transfer_reference AS "transferReference",
         o.transfer_date AS "transferDate",o.proof_url AS "proofUrl",o.created_at AS "createdAt"
         FROM manual_payment_orders o JOIN users u ON u.id=o.user_id
         WHERE ($1='all' OR o.status=$1) ORDER BY o.created_at ASC LIMIT 200`, [status]
      );
      res.json({ orders: result.rows });
    } catch {
      res.status(500).json({ error: { code: 'ADMIN_ORDERS_UNAVAILABLE', message: 'تعذر تحميل طلبات المراجعة.' } });
    }
  });

  router.post('/admin/orders/:id/approve', adminRateLimit, boundedAdminRateLimit, async (req, res) => {
    const actor = user(res);
    if (!(await isAdmin(auth, actor.uid))) { forbidden(res); return; }
    const parsed = decisionSchema.safeParse(req.body ?? {});
    if (!parsed.success) { res.status(400).json({ error: { code: 'INVALID_REVIEW', message: 'ملاحظة المراجعة غير صالحة.' } }); return; }
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const locked = await client.query(
        `SELECT o.*,u.firebase_uid FROM manual_payment_orders o JOIN users u ON u.id=o.user_id
         WHERE o.id=$1 FOR UPDATE OF o`, [req.params.id]
      );
      const order = locked.rows[0];
      if (!order || order.status !== 'submitted') {
        await client.query('ROLLBACK');
        res.status(409).json({ error: { code: 'ORDER_NOT_APPROVABLE', message: 'الطلب ليس في حالة انتظار المراجعة.' } }); return;
      }
      if (order.firebase_uid === actor.uid) {
        await client.query('ROLLBACK');
        res.status(403).json({ error: { code: 'SELF_REVIEW_NOT_ALLOWED', message: 'لا يمكن للمشرف اعتماد طلب الدفع الخاص بحسابه.' } });
        return;
      }
      await client.query('INSERT INTO wallet_accounts(user_id) VALUES($1) ON CONFLICT(user_id) DO NOTHING', [order.user_id]);
      const totalCoins = Number(order.coins) + Number(order.bonus_coins);
      await client.query('UPDATE wallet_accounts SET coin_balance=coin_balance+$1,updated_at=NOW() WHERE user_id=$2', [totalCoins,order.user_id]);
      await client.query(
        `INSERT INTO wallet_transactions(user_id,transaction_type,currency,amount,description,reference_id,idempotency_key)
         VALUES($1,'purchase','coins',$2,$3,$4,$5)`,
        [order.user_id,totalCoins,'شحن عملات عبر CCP/BaridiMob',order.id,order.id]
      );
      await client.query(
        `UPDATE manual_payment_orders SET status='approved',admin_note=$1,reviewed_by=$2,reviewed_at=NOW(),updated_at=NOW() WHERE id=$3`,
        [parsed.data.note,actor.uid,order.id]
      );
      await client.query("INSERT INTO manual_payment_audit(order_id,actor_uid,action,note) VALUES($1,$2,'approved',$3)",[order.id,actor.uid,parsed.data.note]);
      await client.query('COMMIT');
      res.json({ approved: true, orderId: order.id, creditedCoins: totalCoins });
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      res.status(500).json({ error: { code: 'APPROVAL_FAILED', message: 'تعذر اعتماد الطلب. لم يتم تأكيد إضافة العملات.' } });
    } finally { client.release(); }
  });

  router.post('/admin/orders/:id/reject', adminRateLimit, boundedAdminRateLimit, async (req, res) => {
    const actor = user(res);
    if (!(await isAdmin(auth, actor.uid))) { forbidden(res); return; }
    const parsed = decisionSchema.safeParse(req.body ?? {});
    if (!parsed.success) { res.status(400).json({ error: { code: 'INVALID_REVIEW', message: 'ملاحظة الرفض غير صالحة.' } }); return; }
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const locked = await client.query(
        `SELECT o.id,o.status,u.firebase_uid FROM manual_payment_orders o JOIN users u ON u.id=o.user_id
         WHERE o.id=$1 FOR UPDATE OF o`, [req.params.id]
      );
      const order = locked.rows[0];
      if (!order || order.status !== 'submitted') {
        await client.query('ROLLBACK');
        res.status(409).json({ error: { code: 'ORDER_NOT_REJECTABLE', message: 'الطلب ليس في حالة انتظار المراجعة.' } });
        return;
      }
      if (order.firebase_uid === actor.uid) {
        await client.query('ROLLBACK');
        res.status(403).json({ error: { code: 'SELF_REVIEW_NOT_ALLOWED', message: 'لا يمكن للمشرف مراجعة طلب الدفع الخاص بحسابه.' } });
        return;
      }
      const updated = await client.query(
        `UPDATE manual_payment_orders SET status='rejected',admin_note=$1,reviewed_by=$2,reviewed_at=NOW(),updated_at=NOW()
         WHERE id=$3 AND status='submitted' RETURNING id`, [parsed.data.note,actor.uid,req.params.id]
      );
      if (!updated.rowCount) { await client.query('ROLLBACK'); res.status(409).json({ error: { code: 'ORDER_NOT_REJECTABLE', message: 'الطلب ليس في حالة انتظار المراجعة.' } }); return; }
      await client.query("INSERT INTO manual_payment_audit(order_id,actor_uid,action,note) VALUES($1,$2,'rejected',$3)",[req.params.id,actor.uid,parsed.data.note]);
      await client.query('COMMIT');
      res.json({ rejected: true, orderId: req.params.id });
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      res.status(500).json({ error: { code: 'REJECTION_FAILED', message: 'تعذر رفض الطلب.' } });
    } finally { client.release(); }
  });

  return router;
}
