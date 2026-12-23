import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import express from 'express';
import type { Auth } from 'firebase-admin/auth';
import test from 'node:test';
import { createManualPaymentsRouter } from '../src/routes/manualPayments.js';
import { closePool, getPool } from '../src/db/pool.js';

const enabled = process.env.CI_DATABASE_TEST === 'true' && process.env.CI === 'true';

test('manual payment order flow enforces ownership, admin review, and exactly-once credit', {
  skip: !enabled,
}, async (t) => {
  const pool = getPool();
  const suffix = randomUUID().replaceAll('-', '').slice(0, 16);
  const buyerUid = `payment-buyer-${suffix}`;
  const otherUid = `payment-other-${suffix}`;
  const adminUid = `payment-admin-${suffix}`;
  const tokens: Record<string, string> = {
    buyer-token: buyerUid,
    other-token: otherUid,
    admin-token: adminUid,
  };
  const auth = {
    async verifyIdToken(token: string) {
      const uid = tokens[token];
      if (!uid) throw new Error('Invalid token');
      return { uid, email: `${uid}@tokfxe.test`, email_verified: true };
    },
    async getUser(uid: string) {
      return { uid, customClaims: { admin: uid === adminUid } };
    },
  } as unknown as Auth;

  const priorSettings = await pool.query('SELECT * FROM manual_payment_settings WHERE id=1');
  const userIds: string[] = [];
  let server: ReturnType<typeof createServer> | undefined;

  const insertUser = async (uid: string, label: string): Promise<string> => {
    const result = await pool.query(
      `INSERT INTO users(firebase_uid,username,username_lowercase,display_name,email)
       VALUES($1,$2,$3,$4,$5) RETURNING id`,
      [uid, `${label}-${suffix}`, `${label}-${suffix}`, label, `${uid}@tokfxe.test`],
    );
    const id = String(result.rows[0].id);
    userIds.push(id);
    return id;
  };

  const request = async (baseUrl: string, token: string, path: string, method = 'GET', body?: unknown) => {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { response, data: await response.json() as Record<string, any> };
  };

  try {
    const buyerId = await insertUser(buyerUid, 'buyer');
    const otherId = await insertUser(otherUid, 'other');
    const adminId = await insertUser(adminUid, 'admin');

    await pool.query(
      `INSERT INTO manual_payment_settings
       (id,usd_to_dzd_rate,payment_method_label,account_holder,account_identifier,instructions,enabled)
       VALUES(1,1000,'CCP test','Tok Fxe Test','TEST-ACCOUNT','Test only',TRUE)
       ON CONFLICT(id) DO UPDATE SET usd_to_dzd_rate=EXCLUDED.usd_to_dzd_rate,
       payment_method_label=EXCLUDED.payment_method_label,account_holder=EXCLUDED.account_holder,
       account_identifier=EXCLUDED.account_identifier,instructions=EXCLUDED.instructions,enabled=TRUE`,
    );

    const app = express();
    app.use(express.json());
    app.use('/api/manual-payments', createManualPaymentsRouter(auth));
    server = createServer(app);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const baseUrl = `http://127.0.0.1:${address.port}/api/manual-payments`;

    const created = await request(baseUrl, 'buyer-token', '/orders', 'POST', { packageId: 'coins-70' });
    assert.equal(created.response.status, 201);
    const buyerOrderId = created.data.order.id as string;
    assert.equal(created.data.order.amountDZD, 990);
    assert.equal(created.data.order.accountIdentifier, 'TEST-ACCOUNT');

    // A different account cannot submit another user's pending order.
    const crossAccountSubmit = await request(baseUrl, 'other-token', `/orders/${buyerOrderId}/submit`, 'POST', {
      senderName: 'Test Sender',
      transferReference: `CROSS-${suffix}`,
      transferDate: '2026-12-23',
    });
    assert.equal(crossAccountSubmit.response.status, 409);

    // A later settings change must not rewrite the destination snapshot on an existing order.
    await pool.query(
      `UPDATE manual_payment_settings SET account_identifier='CHANGED-ACCOUNT',usd_to_dzd_rate=2000 WHERE id=1`,
    );
    const submitted = await request(baseUrl, 'buyer-token', `/orders/${buyerOrderId}/submit`, 'POST', {
      senderName: 'Test Sender',
      transferReference: `BUYER-${suffix}`,
      transferDate: '2026-12-23',
      proofUrl: 'https://example.test/proof.png',
    });
    assert.equal(submitted.response.status, 200);
    const mine = await request(baseUrl, 'buyer-token', '/orders/mine');
    assert.equal(mine.response.status, 200);
    assert.equal(mine.data.orders[0].accountIdentifier, 'TEST-ACCOUNT');

    const buyerAdminList = await request(baseUrl, 'buyer-token', '/admin/orders');
    assert.equal(buyerAdminList.response.status, 403);

    // A reviewer cannot approve their own payment order.
    const adminOrder = await request(baseUrl, 'admin-token', '/orders', 'POST', { packageId: 'coins-70' });
    assert.equal(adminOrder.response.status, 201);
    const adminOrderId = adminOrder.data.order.id as string;
    const adminSubmitted = await request(baseUrl, 'admin-token', `/orders/${adminOrderId}/submit`, 'POST', {
      senderName: 'Admin Sender',
      transferReference: `ADMIN-${suffix}`,
      transferDate: '2026-12-23',
    });
    assert.equal(adminSubmitted.response.status, 200);
    const selfApproval = await request(baseUrl, 'admin-token', `/admin/orders/${adminOrderId}/approve`, 'POST', {});
    assert.equal(selfApproval.response.status, 403);

    const approved = await request(baseUrl, 'admin-token', `/admin/orders/${buyerOrderId}/approve`, 'POST', {
      note: 'Verified in isolated CI test',
    });
    assert.equal(approved.response.status, 200);
    assert.equal(approved.data.creditedCoins, 70);

    // Replaying approval cannot add a second ledger entry or a second balance credit.
    const replay = await request(baseUrl, 'admin-token', `/admin/orders/${buyerOrderId}/approve`, 'POST', {});
    assert.equal(replay.response.status, 409);
    const balance = await pool.query('SELECT coin_balance FROM wallet_accounts WHERE user_id=$1', [buyerId]);
    assert.equal(Number(balance.rows[0].coin_balance), 70);
    const ledger = await pool.query(
      'SELECT COUNT(*)::int AS count FROM wallet_transactions WHERE user_id=$1 AND reference_id=$2',
      [buyerId, buyerOrderId],
    );
    assert.equal(ledger.rows[0].count, 1);

    // Rejected submissions remain uncredited.
    const otherOrder = await request(baseUrl, 'other-token', '/orders', 'POST', { packageId: 'coins-70' });
    assert.equal(otherOrder.response.status, 201);
    const otherOrderId = otherOrder.data.order.id as string;
    const otherSubmitted = await request(baseUrl, 'other-token', `/orders/${otherOrderId}/submit`, 'POST', {
      senderName: 'Other Sender',
      transferReference: `OTHER-${suffix}`,
      transferDate: '2026-12-23',
    });
    assert.equal(otherSubmitted.response.status, 200);
    const rejected = await request(baseUrl, 'admin-token', `/admin/orders/${otherOrderId}/reject`, 'POST', {
      note: 'Test rejection',
    });
    assert.equal(rejected.response.status, 200);
    const otherBalance = await pool.query('SELECT coin_balance FROM wallet_accounts WHERE user_id=$1', [otherId]);
    assert.equal(otherBalance.rowCount, 0);
  } finally {
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server?.close((error) => error ? reject(error) : resolve());
      });
    }
    if (userIds.length) {
      await pool.query(
        'DELETE FROM manual_payment_audit WHERE order_id IN (SELECT id FROM manual_payment_orders WHERE user_id=ANY($1::bigint[]))',
        [userIds],
      );
      await pool.query('DELETE FROM manual_payment_orders WHERE user_id=ANY($1::bigint[])', [userIds]);
      await pool.query('DELETE FROM wallet_transactions WHERE user_id=ANY($1::bigint[])', [userIds]);
      await pool.query('DELETE FROM wallet_accounts WHERE user_id=ANY($1::bigint[])', [userIds]);
      await pool.query('DELETE FROM users WHERE id=ANY($1::bigint[])', [userIds]);
    }
    if (priorSettings.rowCount) {
      const old = priorSettings.rows[0];
      await pool.query(
        `UPDATE manual_payment_settings SET usd_to_dzd_rate=$1,payment_method_label=$2,account_holder=$3,
         account_identifier=$4,instructions=$5,enabled=$6,updated_by=$7,updated_at=$8 WHERE id=1`,
        [old.usd_to_dzd_rate, old.payment_method_label, old.account_holder, old.account_identifier,
          old.instructions, old.enabled, old.updated_by, old.updated_at],
      );
    } else {
      await pool.query('DELETE FROM manual_payment_settings WHERE id=1');
    }
    await closePool();
  }
});
