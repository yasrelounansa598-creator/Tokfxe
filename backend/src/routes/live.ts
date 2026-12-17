import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Auth } from 'firebase-admin/auth';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { getPool } from '../db/pool.js';
import { requireAuth, type AuthenticatedUser } from '../middleware/requireAuth.js';
import { logger } from '../utils/logger.js';
import { userRateLimit } from '../middleware/userRateLimit.js';

const createSchema = z.object({
  title: z.string().trim().min(1).max(255),
  category: z.string().trim().min(1).max(100).optional(),
  isPrivate: z.boolean().optional().default(false),
  coverUrl: z.string().url().max(2048).optional(),
});

const commentSchema = z.object({
  text: z.string().trim().min(1).max(1000),
});

function liveKitConfig() {
  const endpoint = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();

  if (!endpoint || !apiKey || !apiSecret) return null;

  const serverUrl = endpoint
    .replace(/^https:/i, 'wss:')
    .replace(/^http:/i, 'ws:')
    .replace(/\/+$/, '');

  if (!/^wss?:\/\//i.test(serverUrl)) return null;

  const apiUrl = serverUrl
    .replace(/^wss:/i, 'https:')
    .replace(/^ws:/i, 'http:');

  return { serverUrl, apiUrl, apiKey, apiSecret };
}

function roomClient(config: NonNullable<ReturnType<typeof liveKitConfig>>) {
  return new RoomServiceClient(config.apiUrl, config.apiKey, config.apiSecret);
}

async function issueToken(
  config: NonNullable<ReturnType<typeof liveKitConfig>>,
  roomName: string,
  userId: number,
  role: 'host' | 'viewer',
  streamUid: string,
) {
  const token = new AccessToken(config.apiKey, config.apiSecret, {
    identity: `u_${userId}`,
    ttl: '10m',
  });

  token.metadata = JSON.stringify({ role, streamUid });
  token.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: role === 'host',
    canSubscribe: true,
    canPublishData: true,
  });

  return token.toJwt();
}

function currentUser(res: import('express').Response): AuthenticatedUser {
  return res.locals.authUser as AuthenticatedUser;
}

export function createLiveRouter(auth: Auth): Router {
  const router = Router();
  router.use(
    requireAuth(auth),
    rateLimit({
      windowMs: 60_000,
      limit: 120,
      keyGenerator: (_req, res) => (res.locals.authUser as AuthenticatedUser).uid,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    }),
    userRateLimit({ scope: 'live-api', maxRequests: 120, windowMs: 60_000 }),
  );

  // عرض البثوث العامة النشطة
  router.get('/streams', async (_req, res) => {
    try {
      const result = await getPool().query(`
        SELECT s.stream_uid, s.title, s.category, s.cover_url, s.viewers_count,
               s.likes_count, s.started_at, s.room_name,
               u.firebase_uid AS host_uid,
               u.username, u.display_name, u.photo_url
        FROM live_streams s
        JOIN users u ON u.id = s.host_id
        WHERE s.status = 'live' AND s.is_private = FALSE
        ORDER BY s.started_at DESC
        LIMIT 50
      `);

      const config = liveKitConfig();
      let liveRooms: Map<string, number> | null = null;

      if (config) {
        try {
          const rooms = await roomClient(config).listRooms();
          liveRooms = new Map(
            rooms
              .filter((room) => room.name.startsWith('tokfxe-'))
              .map((room) => [room.name, Number(room.numParticipants) || 0]),
          );
        } catch (error) {
          logger.warn('LiveKit room listing failed; using stored viewer counts', {
            error: error instanceof Error ? error.message : 'UNKNOWN',
          });
        }
      }

      if (liveRooms) {
        const staleRoomNames = result.rows
          .filter((stream) => !liveRooms!.has(stream.room_name))
          .map((stream) => stream.room_name);

        if (staleRoomNames.length > 0) {
          await getPool().query(
            `UPDATE live_streams
             SET status = 'ended', ended_at = COALESCE(ended_at, NOW())
             WHERE status = 'live' AND room_name = ANY($1::text[])`,
            [staleRoomNames],
          );
        }

        const streams = result.rows
          .filter((stream) => liveRooms!.has(stream.room_name))
          .map(({ room_name, ...stream }) => ({
            ...stream,
            viewers_count: liveRooms!.get(room_name) ?? 0,
          }));

        res.json({ streams });
        return;
      }

      const streams = result.rows.map(({ room_name, ...stream }) => stream);
      res.json({ streams });
    } catch (error) {
      logger.error('Live stream listing failed', {
        error: error instanceof Error ? error.message : 'UNKNOWN',
      });
      res.status(500).json({ error: 'تعذر تحميل البثوث' });
    }
  });

  // بدء بث جديد وإصدار رمز المضيف
  router.post(
    '/streams',
    userRateLimit({ scope: 'live-create', maxRequests: 3, windowMs: 60_000 }),
    async (req, res) => {
    const parsed = createSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'بيانات البث غير صحيحة' });
      return;
    }

    if (parsed.data.isPrivate) {
      res.status(400).json({
        error: 'البث الخاص غير متاح حتى اكتمال نظام صلاحيات المشاهدة',
      });
      return;
    }

    const config = liveKitConfig();
    if (!config) {
      res.status(503).json({
        error: 'خدمة البث غير مهيأة. يلزم إعداد LIVEKIT_URL وبيانات الخادم',
      });
      return;
    }

    const user = currentUser(res);
    const roomName = `tokfxe-${randomUUID()}`;
    const streamUid = randomUUID();
    const client = await getPool().connect();
    let transactionStarted = false;
    let roomCreated = false;

    try {
      await client.query('BEGIN');
      transactionStarted = true;

      const userResult = await client.query(
        'SELECT id FROM users WHERE firebase_uid = $1 FOR UPDATE',
        [user.uid],
      );

      if (!userResult.rowCount) {
        await client.query('ROLLBACK');
        transactionStarted = false;
        res.status(409).json({
          error: 'الحساب غير مسجل في قاعدة بيانات Tok Fxe بعد',
          code: 'USER_NOT_SYNCED',
        });
        return;
      }

      const userId = Number(userResult.rows[0].id);

      const active = await client.query(
        "SELECT stream_uid FROM live_streams WHERE host_id = $1 AND status = 'live' LIMIT 1",
        [userId],
      );

      if (active.rowCount) {
        await client.query('ROLLBACK');
        transactionStarted = false;
        res.status(409).json({
          error: 'لديك بث مباشر نشط بالفعل',
          streamUid: active.rows[0].stream_uid,
        });
        return;
      }

      await roomClient(config).createRoom({
        name: roomName,
        emptyTimeout: 60,
        departureTimeout: 30,
        maxParticipants: 500,
      });
      roomCreated = true;

      await client.query(
        `INSERT INTO live_streams
          (stream_uid, host_id, title, category, cover_url, room_name, is_private)
         VALUES ($1, $2, $3, $4, $5, $6, FALSE)`,
        [
          streamUid,
          userId,
          parsed.data.title,
          parsed.data.category ?? 'سوالف ومواهب',
          parsed.data.coverUrl ?? null,
          roomName,
        ],
      );

      const token = await issueToken(
        config, roomName, userId, 'host', streamUid,
      );

      await client.query('COMMIT');
      transactionStarted = false;

      res.status(201).json({
        streamUid,
        roomName,
        serverUrl: config.serverUrl,
        token,
        role: 'host',
      });
    } catch (error) {
      if (transactionStarted) {
        await client.query('ROLLBACK').catch(() => undefined);
      }

      if (roomCreated) {
        await roomClient(config).deleteRoom(roomName).catch(() => undefined);
      }

      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String(error.code)
          : '';

      if (code === '23505') {
        res.status(409).json({ error: 'لديك بث نشط بالفعل' });
      } else {
        logger.error('Live stream creation failed', { code: code || 'UNKNOWN' });
        res.status(500).json({ error: 'تعذر بدء البث المباشر' });
      }
    } finally {
      client.release();
    }
  });

  // إصدار رمز دخول للمشاهد
  router.post('/streams/:streamUid/token', async (req, res) => {
    const config = liveKitConfig();

    if (!config) {
      res.status(503).json({ error: 'خدمة البث غير مهيأة' });
      return;
    }

    try {
      const user = currentUser(res);
      const result = await getPool().query(
        `SELECT s.room_name, s.host_id, s.is_private, s.status, u.id
         FROM live_streams s
         JOIN users u ON u.firebase_uid = $2
         WHERE s.stream_uid = $1`,
        [req.params.streamUid, user.uid],
      );

      if (!result.rowCount || result.rows[0].status !== 'live') {
        res.status(404).json({ error: 'البث غير موجود أو انتهى' });
        return;
      }

      const stream = result.rows[0];

      if (stream.is_private && Number(stream.host_id) !== Number(stream.id)) {
        res.status(403).json({ error: 'لا تملك صلاحية مشاهدة هذا البث' });
        return;
      }

      const token = await issueToken(
        config,
        stream.room_name,
        Number(stream.id),
        'viewer',
        req.params.streamUid,
      );

      res.json({
        serverUrl: config.serverUrl,
        roomName: stream.room_name,
        token,
        role: 'viewer',
      });
    } catch {
      res.status(500).json({ error: 'تعذر إنشاء رمز المشاهدة' });
    }
  });

  // إنهاء البث بواسطة صاحبه فقط
  router.post('/streams/:streamUid/end', async (_req, res) => {
    const config = liveKitConfig();

    if (!config) {
      res.status(503).json({ error: 'خدمة البث غير مهيأة' });
      return;
    }

    try {
      const user = currentUser(res);
      const result = await getPool().query(
        `UPDATE live_streams s
         SET status = 'ended', ended_at = NOW()
         FROM users u
         WHERE s.host_id = u.id
           AND u.firebase_uid = $2
           AND s.stream_uid = $1
           AND s.status = 'live'
         RETURNING s.room_name`,
        [_req.params.streamUid, user.uid],
      );

      if (!result.rowCount) {
        res.status(404).json({ error: 'البث غير موجود أو ليس بثك' });
        return;
      }

      let cleanupPending = false;
      try {
        await roomClient(config).deleteRoom(result.rows[0].room_name);
      } catch {
        cleanupPending = true;
      }

      res.json({ ended: true, cleanupPending });
    } catch {
      res.status(500).json({ error: 'تعذر إنهاء البث' });
    }
  });

  // قراءة تعليقات البث
  router.get('/streams/:streamUid/comments', async (req, res) => {
    try {
      const result = await getPool().query(
        `SELECT c.id, c.text, c.created_at, u.username, u.display_name, u.photo_url
         FROM live_stream_comments c
         JOIN live_streams s ON s.id = c.stream_id
         JOIN users u ON u.id = c.user_id
         WHERE s.stream_uid = $1
           AND s.is_private = FALSE
         ORDER BY c.created_at DESC
         LIMIT 100`,
        [req.params.streamUid],
      );

      res.json({ comments: result.rows.reverse() });
    } catch {
      res.status(500).json({ error: 'تعذر تحميل التعليقات' });
    }
  });

  // حفظ تعليق في قاعدة البيانات
  router.post(
    '/streams/:streamUid/comments',
    userRateLimit({ scope: 'live-comments', maxRequests: 30, windowMs: 60_000 }),
    async (req, res) => {
    const parsed = commentSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'نص التعليق غير صحيح' });
      return;
    }

    try {
      const user = currentUser(res);
      const result = await getPool().query(
        `INSERT INTO live_stream_comments (stream_id, user_id, text)
         SELECT s.id, u.id, $3
         FROM live_streams s
         JOIN users u ON u.firebase_uid = $2
         WHERE s.stream_uid = $1
           AND s.status = 'live'
           AND s.is_private = FALSE
         RETURNING id, text, created_at`,
        [req.params.streamUid, user.uid, parsed.data.text],
      );

      if (!result.rowCount) {
        res.status(404).json({ error: 'البث غير موجود أو انتهى أو الحساب غير متزامن' });
        return;
      }

      res.status(201).json({ comment: result.rows[0] });
    } catch {
      res.status(500).json({ error: 'تعذر حفظ التعليق' });
    }
  });

  return router;
}
