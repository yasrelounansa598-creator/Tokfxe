import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Auth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getPool } from '../db/pool.js';
import { requireAuth, type AuthenticatedUser } from '../middleware/requireAuth.js';
import { logger } from '../utils/logger.js';
import { userRateLimit } from '../middleware/userRateLimit.js';
import {
  broadcastLiveRoomEvent,
  createRoomServiceClient,
  getLiveKitConfig,
  issueLiveKitParticipantToken,
  kickLiveKitParticipant,
  updateLiveKitParticipantPublishPermission,
} from '../utils/liveKitHelper.js';
import { getLiveReplayConfig, startLiveReplayRecording, stopLiveReplayRecording } from '../utils/liveReplayHelper.js';
import { createLiveReplayPresignedUrl } from '../utils/liveReplayUrl.js';

const safeUrlSchema = z
  .string()
  .trim()
  .max(85_000)
  .refine(
    (value) =>
      value === '' ||
      /^https?:\/\//i.test(value) ||
      value.startsWith('/') ||
      /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(value),
    'رابط الصورة غير صالح.',
  );

const createSchema = z.object({
  title: z.string().trim().min(1).max(255),
  category: z.string().trim().min(1).max(100).optional(),
  coverUrl: safeUrlSchema.optional().default(''),
  isPrivate: z.boolean().optional().default(false),
  allowComments: z.boolean().optional().default(true),
  commentsFollowersOnly: z.boolean().optional().default(false),
  slowModeSeconds: z.number().int().min(0).max(120).optional().default(0),
  allowGifts: z.boolean().optional().default(true),
  allowGuestRequests: z.boolean().optional().default(true),
  allowPolls: z.boolean().optional().default(true),
  allowScreenShare: z.boolean().optional().default(true),
  playTogetherMode: z.enum(['none', 'pk', 'quiz', 'challenge']).optional().default('none'),
});

const settingsSchema = z.object({
  allowComments: z.boolean().optional(),
  commentsFollowersOnly: z.boolean().optional(),
  slowModeSeconds: z.number().int().min(0).max(120).optional(),
  allowGifts: z.boolean().optional(),
  allowGuestRequests: z.boolean().optional(),
  allowPolls: z.boolean().optional(),
  allowScreenShare: z.boolean().optional(),
  playTogetherMode: z.enum(['none', 'pk', 'quiz', 'challenge']).optional(),
});

const commentSchema = z.object({
  text: z.string().trim().min(1).max(1000),
});

const createPollSchema = z.object({
  question: z.string().trim().min(2).max(240),
  options: z.array(z.string().trim().min(1).max(80)).min(2).max(4),
  durationSeconds: z.number().int().min(15).max(600).optional().default(120),
});

const votePollSchema = z.object({
  optionId: z.string().trim().min(1).max(64),
});

const guestTargetSchema = z.object({
  targetUid: z.string().trim().min(1).max(128),
});

const banSchema = z.object({
  targetUid: z.string().trim().min(1).max(128),
  reason: z.string().trim().max(255).optional().default('مخالفة قواعد البث'),
});

const reportSchema = z.object({
  targetUid: z.string().trim().min(1).max(128).optional(),
  commentId: z.coerce.number().int().positive().optional(),
  reason: z.string().trim().min(2).max(120),
  details: z.string().trim().max(500).optional().default(''),
});

const likeSchema = z.object({
  count: z.number().int().min(1).max(10).optional().default(1),
});

export interface PollOptionRow {
  id: string;
  label: string;
}

export interface PollWithCounts {
  pollUid: string;
  question: string;
  status: 'active' | 'closed';
  endsAt: string | null;
  createdAt: string;
  totalVotes: number;
  myVoteOptionId: string | null;
  options: Array<{
    id: string;
    label: string;
    votes: number;
  }>;
}

function currentUser(res: import('express').Response): AuthenticatedUser {
  return res.locals.authUser as AuthenticatedUser;
}

async function buildPollPayload(
  streamId: number,
  currentUserId: number | null,
): Promise<PollWithCounts | null> {
  const pool = getPool();
  const pollRes = await pool.query(
    `SELECT id, poll_uid, question, options, status, ends_at, created_at
     FROM live_stream_polls
     WHERE stream_id = $1
     ORDER BY created_at DESC
     LIMIT 1`,
    [streamId],
  );
  if (!pollRes.rowCount) return null;

  const row = pollRes.rows[0];
  let status = row.status as 'active' | 'closed';
  if (status === 'active' && row.ends_at && new Date(row.ends_at).getTime() <= Date.now()) {
    await pool.query(
      `UPDATE live_stream_polls SET status = 'closed', closed_at = COALESCE(closed_at, NOW()) WHERE id = $1`,
      [row.id],
    );
    status = 'closed';
  }

  const rawOptions = Array.isArray(row.options) ? (row.options as PollOptionRow[]) : [];
  const countsRes = await pool.query(
    `SELECT option_id, COUNT(*)::int AS votes
     FROM live_poll_votes
     WHERE poll_id = $1
     GROUP BY option_id`,
    [row.id],
  );
  const countsMap = new Map<string, number>(
    countsRes.rows.map((item) => [String(item.option_id), Number(item.votes) || 0]),
  );

  let myVoteOptionId: string | null = null;
  if (currentUserId !== null) {
    const myVoteRes = await pool.query(
      `SELECT option_id FROM live_poll_votes WHERE poll_id = $1 AND user_id = $2`,
      [row.id, currentUserId],
    );
    myVoteOptionId = myVoteRes.rowCount ? String(myVoteRes.rows[0].option_id) : null;
  }

  const options = rawOptions.map((opt) => ({
    id: String(opt.id),
    label: String(opt.label),
    votes: countsMap.get(String(opt.id)) ?? 0,
  }));

  const totalVotes = options.reduce((sum, opt) => sum + opt.votes, 0);

  return {
    pollUid: String(row.poll_uid),
    question: String(row.question),
    status,
    endsAt: row.ends_at ? new Date(row.ends_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    totalVotes,
    myVoteOptionId,
    options,
  };
}

async function listStreamGuests(streamId: number) {
  const res = await getPool().query(
    `SELECT g.direction, g.status, g.updated_at,
            u.firebase_uid AS uid, u.username, u.display_name, u.photo_url
     FROM live_stream_guests g
     JOIN users u ON u.id = g.user_id
     WHERE g.stream_id = $1 AND g.status IN ('pending', 'accepted')
     ORDER BY g.updated_at DESC`,
    [streamId],
  );
  return res.rows.map((row) => ({
    uid: String(row.uid),
    username: String(row.username),
    displayName: String(row.display_name || row.username),
    photoUrl: row.photo_url ? String(row.photo_url) : '',
    direction: row.direction as 'request' | 'invite',
    status: row.status as 'pending' | 'accepted',
    updatedAt: new Date(row.updated_at).toISOString(),
  }));
}

export function createLiveRouter(auth: Auth): Router {
  const router = Router();
  router.use(
    requireAuth(auth),
    rateLimit({
      windowMs: 60_000,
      limit: 180,
      keyGenerator: (_req, res) => (res.locals.authUser as AuthenticatedUser).uid,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    }),
    userRateLimit({ scope: 'live-api', maxRequests: 180, windowMs: 60_000 }),
  );

  // List active public live streams
  router.get('/streams', async (_req, res) => {
    try {
      const result = await getPool().query(`
        SELECT s.stream_uid, s.title, s.category, s.cover_url, s.viewers_count,
               s.likes_count, s.diamonds_count, s.started_at, s.room_name,
               s.allow_comments, s.comments_followers_only, s.slow_mode_seconds,
               s.allow_gifts, s.allow_guest_requests, s.allow_polls, s.allow_screen_share,
               s.play_together_mode,
               u.firebase_uid AS host_uid,
               u.username, u.display_name, u.photo_url
        FROM live_streams s
        JOIN users u ON u.id = s.host_id
        WHERE s.status = 'live' AND s.is_private = FALSE
        ORDER BY s.started_at DESC
        LIMIT 50
      `);

      const config = getLiveKitConfig();
      let liveRooms: Map<string, number> | null = null;

      if (config) {
        try {
          const rooms = await createRoomServiceClient(config).listRooms();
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
        const graceCutoffMs = Date.now() - 20_000;
        const staleRoomNames = result.rows
          .filter((stream) => {
            const startedMs = new Date(stream.started_at).getTime();
            return !liveRooms!.has(stream.room_name) && startedMs < graceCutoffMs;
          })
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
          .filter((stream) => {
            const startedMs = new Date(stream.started_at).getTime();
            return liveRooms!.has(stream.room_name) || startedMs >= graceCutoffMs;
          })
          .map(({ room_name, ...stream }) => ({
            ...stream,
            viewers_count: Math.max(1, liveRooms!.get(room_name) ?? Number(stream.viewers_count) ?? 1),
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

  // Start a new broadcast and issue host token
  router.post(
    '/streams',
    userRateLimit({ scope: 'live-create', maxRequests: 5, windowMs: 60_000 }),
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

      const config = getLiveKitConfig();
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
          'SELECT id, username, display_name, photo_url FROM users WHERE firebase_uid = $1 FOR UPDATE',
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

        const userRow = userResult.rows[0];
        const userId = Number(userRow.id);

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

        await createRoomServiceClient(config).createRoom({
          name: roomName,
          emptyTimeout: 90,
          departureTimeout: 45,
          maxParticipants: 500,
        });
        roomCreated = true;

        const d = parsed.data;
        const streamInsert = await client.query(
          `INSERT INTO live_streams
            (stream_uid, host_id, title, category, cover_url, room_name, is_private,
             allow_comments, comments_followers_only, slow_mode_seconds,
             allow_gifts, allow_guest_requests, allow_polls, allow_screen_share, play_together_mode)
           VALUES ($1, $2, $3, $4, $5, $6, FALSE, $7, $8, $9, $10, $11, $12, $13, $14)
           RETURNING id`,
          [
            streamUid,
            userId,
            d.title,
            d.category ?? 'سوالف ومواهب',
            d.coverUrl ?? '',
            roomName,
            d.allowComments,
            d.commentsFollowersOnly,
            d.slowModeSeconds,
            d.allowGifts,
            d.allowGuestRequests,
            d.allowPolls,
            d.allowScreenShare,
            d.playTogetherMode,
          ],
        );

        const replayConfigured = getLiveReplayConfig() !== null;
        await client.query(
          `INSERT INTO live_stream_replays (stream_id, stream_uid, status)
           VALUES ($1, $2, $3)`,
          [Number(streamInsert.rows[0].id), streamUid, replayConfigured ? 'starting' : 'disabled'],
        );

        const token = await issueLiveKitParticipantToken({
          config,
          roomName,
          userId,
          firebaseUid: user.uid,
          username: String(userRow.username),
          displayName: String(userRow.display_name || userRow.username),
          photoUrl: userRow.photo_url ? String(userRow.photo_url) : '',
          role: 'host',
          streamUid,
          allowScreenShare: d.allowScreenShare,
        });

        await client.query('COMMIT');
        transactionStarted = false;

        if (replayConfigured) {
          try {
            const replay = await startLiveReplayRecording({ liveKit: config, roomName, streamUid });
            if (replay) {
              const replayState = await getPool().query<{ status: string }>(
                `UPDATE live_stream_replays
                 SET egress_id = $1,
                     object_key = $2,
                     status = CASE
                       WHEN status = 'completed' THEN 'completed'
                       WHEN EXISTS (
                         SELECT 1 FROM live_streams
                         WHERE stream_uid = $3 AND status = 'live'
                       ) THEN 'active'
                       ELSE 'stopping'
                     END,
                     started_at = COALESCE(started_at, NOW()),
                     ended_at = CASE
                       WHEN EXISTS (
                         SELECT 1 FROM live_streams
                         WHERE stream_uid = $3 AND status <> 'live'
                       ) THEN COALESCE(ended_at, NOW())
                       ELSE ended_at
                     END,
                     updated_at = NOW()
                 WHERE stream_uid = $3 AND status IN ('starting', 'active', 'completed')
                 RETURNING status`,
                [replay.egressId, replay.objectKey, streamUid],
              );

              // The host may end the stream while Egress is starting. Do not leave
              // a recording running after the room has already been closed.
              if (replayState.rows[0]?.status === 'stopping') {
                await stopLiveReplayRecording({ liveKit: config, egressId: replay.egressId }).catch((stopError) => {
                  logger.warn('Replay started after stream end; Egress stop will be reconciled by webhook', {
                    streamUid,
                    error: stopError instanceof Error ? stopError.message : 'UNKNOWN',
                  });
                });
                res.status(409).json({
                  error: 'انتهى البث أثناء بدء التسجيل. تمت جدولة إيقاف التسجيل.',
                  code: 'STREAM_ENDED_DURING_STARTUP',
                });
                return;
              }
            }
          } catch (error) {
            await getPool().query(
              `UPDATE live_stream_replays
               SET status = 'failed', failure_reason = $1, updated_at = NOW()
               WHERE stream_uid = $2 AND status = 'starting'`,
              [error instanceof Error ? error.message.slice(0, 500) : 'Egress start failed', streamUid],
            ).catch(() => undefined);
            logger.warn('Live replay recording could not start; stream will continue without replay', {
              streamUid,
              error: error instanceof Error ? error.message : 'UNKNOWN',
            });
          }
        }

        res.status(201).json({
          streamUid,
          roomName,
          serverUrl: config.serverUrl,
          token,
          role: 'host',
          settings: {
            allowComments: d.allowComments,
            commentsFollowersOnly: d.commentsFollowersOnly,
            slowModeSeconds: d.slowModeSeconds,
            allowGifts: d.allowGifts,
            allowGuestRequests: d.allowGuestRequests,
            allowPolls: d.allowPolls,
            allowScreenShare: d.allowScreenShare,
            playTogetherMode: d.playTogetherMode,
          },
        });
      } catch (error) {
        if (transactionStarted) {
          await client.query('ROLLBACK').catch(() => undefined);
        }
        if (roomCreated) {
          await createRoomServiceClient(config).deleteRoom(roomName).catch(() => undefined);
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
    },
  );

  // Full authoritative live room state (settings, poll, guests, pinned comment, stats)
  router.get('/streams/:streamUid/state', async (req, res) => {
    try {
      const user = currentUser(res);
      const streamRes = await getPool().query(
        `SELECT s.id, s.stream_uid, s.title, s.category, s.cover_url, s.status,
                s.viewers_count, s.likes_count, s.diamonds_count, s.started_at, s.room_name,
                s.allow_comments, s.comments_followers_only, s.slow_mode_seconds,
                s.allow_gifts, s.allow_guest_requests, s.allow_polls, s.allow_screen_share,
                s.play_together_mode,
                host.firebase_uid AS host_uid, host.username AS host_username,
                host.display_name AS host_display_name, host.photo_url AS host_photo_url
         FROM live_streams s
         JOIN users host ON host.id = s.host_id
         WHERE s.stream_uid = $1`,
        [req.params.streamUid],
      );

      if (!streamRes.rowCount) {
        res.status(404).json({ error: 'البث غير موجود' });
        return;
      }

      const stream = streamRes.rows[0];
      const userRes = await getPool().query(
        'SELECT id FROM users WHERE firebase_uid = $1',
        [user.uid],
      );
      const currentUserId = userRes.rowCount ? Number(userRes.rows[0].id) : null;

      if (currentUserId !== null) {
        const banRes = await getPool().query(
          'SELECT 1 FROM live_stream_bans WHERE stream_id = $1 AND user_id = $2',
          [stream.id, currentUserId],
        );
        if (banRes.rowCount) {
          res.status(403).json({ error: 'تم حظرك من هذا البث المباشر', code: 'BANNED_FROM_STREAM' });
          return;
        }
      }

      const [activePoll, guests, pinnedCommentRes] = await Promise.all([
        buildPollPayload(Number(stream.id), currentUserId),
        listStreamGuests(Number(stream.id)),
        getPool().query(
          `SELECT c.id, c.text, c.created_at, c.is_pinned, c.is_gift, c.gift_id,
                  u.firebase_uid AS user_uid, u.username, u.display_name, u.photo_url,
                  (u.id = s.host_id) AS is_host
           FROM live_stream_comments c
           JOIN live_streams s ON s.id = c.stream_id
           JOIN users u ON u.id = c.user_id
           WHERE c.stream_id = $1 AND c.is_pinned = TRUE
           ORDER BY c.created_at DESC
           LIMIT 1`,
          [stream.id],
        ),
      ]);

      res.json({
        stream: {
          streamUid: stream.stream_uid,
          title: stream.title,
          category: stream.category,
          coverUrl: stream.cover_url,
          status: stream.status,
          viewersCount: Number(stream.viewers_count) || 1,
          likesCount: Number(stream.likes_count) || 0,
          diamondsCount: Number(stream.diamonds_count) || 0,
          hostUid: stream.host_uid,
          hostUsername: stream.host_username,
          hostDisplayName: stream.host_display_name,
          hostPhotoUrl: stream.host_photo_url,
          settings: {
            allowComments: Boolean(stream.allow_comments),
            commentsFollowersOnly: Boolean(stream.comments_followers_only),
            slowModeSeconds: Number(stream.slow_mode_seconds) || 0,
            allowGifts: Boolean(stream.allow_gifts),
            allowGuestRequests: Boolean(stream.allow_guest_requests),
            allowPolls: Boolean(stream.allow_polls),
            allowScreenShare: Boolean(stream.allow_screen_share),
            playTogetherMode: String(stream.play_together_mode || 'none'),
          },
        },
        activePoll,
        guests,
        pinnedComment: pinnedCommentRes.rowCount ? pinnedCommentRes.rows[0] : null,
      });
    } catch (error) {
      logger.error('Failed to fetch stream state', {
        error: error instanceof Error ? error.message : 'UNKNOWN',
      });
      res.status(500).json({ error: 'تعذر تحميل حالة البث' });
    }
  });

  // Host-only stream settings update
  router.patch('/streams/:streamUid/settings', async (req, res) => {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'إعدادات البث غير صالحة' });
      return;
    }

    try {
      const user = currentUser(res);
      const streamRes = await getPool().query(
        `SELECT s.id, s.room_name, s.allow_comments, s.comments_followers_only,
                s.slow_mode_seconds, s.allow_gifts, s.allow_guest_requests,
                s.allow_polls, s.allow_screen_share, s.play_together_mode
         FROM live_streams s
         JOIN users host ON host.id = s.host_id
         WHERE s.stream_uid = $1 AND host.firebase_uid = $2 AND s.status = 'live'`,
        [req.params.streamUid, user.uid],
      );

      if (!streamRes.rowCount) {
        res.status(403).json({ error: 'المضيف فقط يمكنه تعديل إعدادات البث' });
        return;
      }

      const current = streamRes.rows[0];
      const nextSettings = {
        allowComments: parsed.data.allowComments ?? Boolean(current.allow_comments),
        commentsFollowersOnly:
          parsed.data.commentsFollowersOnly ?? Boolean(current.comments_followers_only),
        slowModeSeconds: parsed.data.slowModeSeconds ?? Number(current.slow_mode_seconds),
        allowGifts: parsed.data.allowGifts ?? Boolean(current.allow_gifts),
        allowGuestRequests:
          parsed.data.allowGuestRequests ?? Boolean(current.allow_guest_requests),
        allowPolls: parsed.data.allowPolls ?? Boolean(current.allow_polls),
        allowScreenShare:
          parsed.data.allowScreenShare ?? Boolean(current.allow_screen_share),
        playTogetherMode:
          parsed.data.playTogetherMode ?? String(current.play_together_mode || 'none'),
      };

      await getPool().query(
        `UPDATE live_streams
         SET allow_comments = $1,
             comments_followers_only = $2,
             slow_mode_seconds = $3,
             allow_gifts = $4,
             allow_guest_requests = $5,
             allow_polls = $6,
             allow_screen_share = $7,
             play_together_mode = $8
         WHERE id = $9`,
        [
          nextSettings.allowComments,
          nextSettings.commentsFollowersOnly,
          nextSettings.slowModeSeconds,
          nextSettings.allowGifts,
          nextSettings.allowGuestRequests,
          nextSettings.allowPolls,
          nextSettings.allowScreenShare,
          nextSettings.playTogetherMode,
          current.id,
        ],
      );

      if (!nextSettings.allowPolls) {
        await getPool().query(
          `UPDATE live_stream_polls SET status = 'closed', closed_at = COALESCE(closed_at, NOW())
           WHERE stream_id = $1 AND status = 'active'`,
          [current.id],
        );
      }

      await broadcastLiveRoomEvent(String(current.room_name), 'tokfxe_settings', {
        streamUid: req.params.streamUid,
        settings: nextSettings,
      });

      res.json({ settings: nextSettings });
    } catch {
      res.status(500).json({ error: 'تعذر تحديث إعدادات البث' });
    }
  });

  // Issue participant token (host / accepted guest / viewer) with ban check
  router.post('/streams/:streamUid/token', async (req, res) => {
    const config = getLiveKitConfig();
    if (!config) {
      res.status(503).json({ error: 'خدمة البث غير مهيأة' });
      return;
    }

    try {
      const user = currentUser(res);
      const result = await getPool().query(
        `SELECT s.id AS stream_id, s.room_name, s.host_id, s.is_private, s.status, s.allow_screen_share,
                u.id AS user_id, u.username, u.display_name, u.photo_url
         FROM live_streams s
         JOIN users u ON u.firebase_uid = $2
         WHERE s.stream_uid = $1`,
        [req.params.streamUid, user.uid],
      );

      if (!result.rowCount || result.rows[0].status !== 'live') {
        res.status(404).json({ error: 'البث غير موجود أو انتهى' });
        return;
      }

      const row = result.rows[0];
      const streamId = Number(row.stream_id);
      const userId = Number(row.user_id);

      const banRes = await getPool().query(
        'SELECT 1 FROM live_stream_bans WHERE stream_id = $1 AND user_id = $2',
        [streamId, userId],
      );
      if (banRes.rowCount) {
        res.status(403).json({ error: 'تم حظرك من دخول هذا البث المباشر' });
        return;
      }

      if (row.is_private && Number(row.host_id) !== userId) {
        res.status(403).json({ error: 'لا تملك صلاحية مشاهدة هذا البث' });
        return;
      }

      let role: 'host' | 'guest' | 'viewer' = 'viewer';
      if (Number(row.host_id) === userId) {
        role = 'host';
      } else {
        const guestRes = await getPool().query(
          "SELECT 1 FROM live_stream_guests WHERE stream_id = $1 AND user_id = $2 AND status = 'accepted'",
          [streamId, userId],
        );
        if (guestRes.rowCount) {
          role = 'guest';
        }
      }

      const token = await issueLiveKitParticipantToken({
        config,
        roomName: String(row.room_name),
        userId,
        firebaseUid: user.uid,
        username: String(row.username),
        displayName: String(row.display_name || row.username),
        photoUrl: row.photo_url ? String(row.photo_url) : '',
        role,
        streamUid: req.params.streamUid,
        allowScreenShare: Boolean(row.allow_screen_share),
      });

      res.json({
        streamUid: req.params.streamUid,
        serverUrl: config.serverUrl,
        roomName: row.room_name,
        token,
        role,
      });
    } catch {
      res.status(500).json({ error: 'تعذر إنشاء رمز المشاهدة' });
    }
  });

  // List completed replays owned by the authenticated host.
  router.get('/replays', async (_req, res) => {
    try {
      const user = currentUser(res);
      const result = await getPool().query(
        `SELECT r.stream_uid, r.object_key, r.started_at, r.ended_at, r.completed_at,
                s.title, s.cover_url
         FROM live_stream_replays r
         JOIN live_streams s ON s.id = r.stream_id
         JOIN users host ON host.id = s.host_id
         WHERE host.firebase_uid = $1 AND r.status = 'completed'
           AND r.object_key IS NOT NULL
         ORDER BY r.completed_at DESC NULLS LAST
         LIMIT 50`,
        [user.uid],
      );

      const storage = getLiveReplayConfig();
      const replays = storage
        ? result.rows.map((row) => {
            const signed = createLiveReplayPresignedUrl(storage, String(row.object_key), 900);
            return {
              streamUid: String(row.stream_uid),
              title: String(row.title || 'بث مباشر'),
              coverUrl: row.cover_url ? String(row.cover_url) : '',
              playbackUrl: signed.url,
              playbackUrlExpiresAt: signed.expiresAt,
              startedAt: row.started_at,
              endedAt: row.ended_at,
              completedAt: row.completed_at,
            };
          })
        : [];

      res.json({ replays });
    } catch {
      res.status(500).json({ error: 'تعذر تحميل تسجيلات البث' });
    }
  });

  // Host-only replay status. A replay is available only after a verified Egress completion webhook.
  router.get('/streams/:streamUid/replay', async (req, res) => {
    try {
      const user = currentUser(res);
      const result = await getPool().query(
        `SELECT r.status, r.object_key, r.started_at, r.ended_at, r.completed_at
         FROM live_stream_replays r
         JOIN live_streams s ON s.id = r.stream_id
         JOIN users host ON host.id = s.host_id
         WHERE r.stream_uid = $1 AND host.firebase_uid = $2`,
        [req.params.streamUid, user.uid],
      );

      if (!result.rowCount) {
        res.status(404).json({ error: 'تسجيل الإعادة غير موجود' });
        return;
      }

      const replay = result.rows[0] as {
        status: string;
        object_key: string | null;
        started_at: Date | null;
        ended_at: Date | null;
        completed_at: Date | null;
      };
      let playbackUrl: string | null = null;
      let playbackUrlExpiresAt: string | null = null;
      const storage = getLiveReplayConfig();
      if (replay.status === 'completed' && replay.object_key && storage) {
        const signed = createLiveReplayPresignedUrl(storage, replay.object_key, 900);
        playbackUrl = signed.url;
        playbackUrlExpiresAt = signed.expiresAt;
      }

      res.json({
        status: replay.status,
        available: playbackUrl !== null,
        playbackUrl,
        playbackUrlExpiresAt,
        startedAt: replay.started_at,
        endedAt: replay.ended_at,
        completedAt: replay.completed_at,
      });
    } catch {
      res.status(500).json({ error: 'تعذر تحميل حالة إعادة البث' });
    }
  });

  // End live stream (host only)
  router.post('/streams/:streamUid/end', async (req, res) => {
    const config = getLiveKitConfig();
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
        [req.params.streamUid, user.uid],
      );

      if (!result.rowCount) {
        res.status(403).json({ error: 'البث غير موجود أو ليس لديك صلاحية إنهائه' });
        return;
      }

      let cleanupPending = false;
      const replayResult = await getPool().query(
        `SELECT egress_id, status FROM live_stream_replays WHERE stream_uid = $1`,
        [req.params.streamUid],
      );
      const replay = replayResult.rows[0] as { egress_id: string | null; status: string } | undefined;
      if (replay?.egress_id && ['active', 'stopping'].includes(replay.status)) {
        try {
          await stopLiveReplayRecording({ liveKit: config, egressId: replay.egress_id });
          await getPool().query(
            `UPDATE live_stream_replays
             SET status = 'stopping', ended_at = COALESCE(ended_at, NOW()), updated_at = NOW()
             WHERE stream_uid = $1 AND egress_id = $2 AND status = 'active'`,
            [req.params.streamUid, replay.egress_id],
          );
        } catch (error) {
          cleanupPending = true;
          logger.warn('Could not stop LiveKit replay egress cleanly', {
            streamUid: req.params.streamUid,
            error: error instanceof Error ? error.message : 'UNKNOWN',
          });
        }
      }

      if (!cleanupPending) {
        try {
          await createRoomServiceClient(config).deleteRoom(result.rows[0].room_name);
        } catch {
          cleanupPending = true;
        }
      }

      res.json({ ended: true, cleanupPending });
    } catch {
      res.status(500).json({ error: 'تعذر إنهاء البث' });
    }
  });

  // Read stream comments
  router.get('/streams/:streamUid/comments', async (req, res) => {
    try {
      const user = currentUser(res);
      const result = await getPool().query(
        `SELECT c.id, c.text, c.created_at, c.is_pinned, c.is_gift, c.gift_id,
                u.firebase_uid AS user_uid, u.username, u.display_name, u.photo_url,
                (u.id = s.host_id) AS is_host
         FROM live_stream_comments c
         JOIN live_streams s ON s.id = c.stream_id
         JOIN users u ON u.id = c.user_id
         WHERE s.stream_uid = $1
           AND s.is_private = FALSE
           AND NOT EXISTS (
             SELECT 1 FROM live_stream_bans b
             JOIN users viewer ON viewer.id = b.user_id
             WHERE b.stream_id = s.id AND viewer.firebase_uid = $2
           )
         ORDER BY c.created_at DESC
         LIMIT 100`,
        [req.params.streamUid, user.uid],
      );

      res.json({ comments: result.rows.reverse() });
    } catch {
      res.status(500).json({ error: 'تعذر تحميل التعليقات' });
    }
  });

  // Create live comment (checks ban, allow_comments, slow mode)
  router.post(
    '/streams/:streamUid/comments',
    userRateLimit({ scope: 'live-comments', maxRequests: 30, windowMs: 60_000 }),
    async (req, res) => {
      const parsed = commentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'نص التعليق غير صحيح' });
        return;
      }

      const client = await getPool().connect();
      let transactionStarted = false;
      try {
        const user = currentUser(res);
        const infoRes = await getPool().query(
          `SELECT s.id AS stream_id, s.room_name, s.host_id, s.status, s.is_private,
                  s.allow_comments, s.comments_followers_only, s.slow_mode_seconds,
                  host.firebase_uid AS host_uid,
                  u.id AS user_id, u.username, u.display_name, u.photo_url
           FROM live_streams s
           JOIN users host ON host.id = s.host_id
           JOIN users u ON u.firebase_uid = $2
           WHERE s.stream_uid = $1`,
          [req.params.streamUid, user.uid],
        );

        if (!infoRes.rowCount || infoRes.rows[0].status !== 'live' || infoRes.rows[0].is_private) {
          res.status(404).json({ error: 'البث غير موجود أو انتهى أو الحساب غير متزامن' });
          return;
        }

        const info = infoRes.rows[0];
        const isHost = Number(info.host_id) === Number(info.user_id);

        const banRes = await getPool().query(
          'SELECT 1 FROM live_stream_bans WHERE stream_id = $1 AND user_id = $2',
          [info.stream_id, info.user_id],
        );
        if (banRes.rowCount) {
          res.status(403).json({ error: 'تم حظرك من التعليق في هذا البث' });
          return;
        }

        if (!isHost && !info.allow_comments) {
          res.status(403).json({ error: 'المضيف أوقف التعليقات في هذا البث حالياً' });
          return;
        }

        if (!isHost && info.comments_followers_only) {
          const follow = await getFirestore().collection('follows').doc(`${user.uid}_${info.host_uid}`).get();
          if (!follow.exists || follow.get('status') !== 'active') {
            res.status(403).json({ error: 'التعليقات متاحة لمتابعي المضيف فقط', code: 'FOLLOW_REQUIRED' });
            return;
          }
        }

        await client.query('BEGIN');
        transactionStarted = true;
        await client.query(
          'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
          [`live-comment:${info.stream_id}:${info.user_id}`],
        );

        const slowMode = Number(info.slow_mode_seconds) || 0;
        if (!isHost && slowMode > 0) {
          const lastCommentRes = await client.query(
            `SELECT created_at FROM live_stream_comments
             WHERE stream_id = $1 AND user_id = $2 AND is_gift = FALSE
             ORDER BY created_at DESC LIMIT 1`,
            [info.stream_id, info.user_id],
          );
          if (lastCommentRes.rowCount) {
            const elapsedSec = (Date.now() - new Date(lastCommentRes.rows[0].created_at).getTime()) / 1000;
            if (elapsedSec < slowMode) {
              await client.query('ROLLBACK');
              transactionStarted = false;
              res.status(429).json({
                error: `الوضع البطيء مفعّل: انتظر ${Math.ceil(slowMode - elapsedSec)} ثوانٍ قبل التعليق التالي.`,
              });
              return;
            }
          }
        }

        const inserted = await client.query(
          `INSERT INTO live_stream_comments (stream_id, user_id, text)
           VALUES ($1, $2, $3)
           RETURNING id, text, created_at, is_pinned, is_gift, gift_id`,
          [info.stream_id, info.user_id, parsed.data.text],
        );
        await client.query('COMMIT');
        transactionStarted = false;

        const commentPayload = {
          id: inserted.rows[0].id,
          text: inserted.rows[0].text,
          created_at: inserted.rows[0].created_at,
          is_pinned: Boolean(inserted.rows[0].is_pinned),
          is_gift: Boolean(inserted.rows[0].is_gift),
          gift_id: inserted.rows[0].gift_id ?? null,
          user_uid: user.uid,
          username: info.username,
          display_name: info.display_name || info.username,
          photo_url: info.photo_url || null,
          is_host: isHost,
        };

        await broadcastLiveRoomEvent(String(info.room_name), 'tokfxe_comment', {
          streamUid: req.params.streamUid,
          comment: commentPayload,
        });

        res.status(201).json({ comment: commentPayload });
      } catch {
        if (transactionStarted) await client.query('ROLLBACK').catch(() => undefined);
        res.status(500).json({ error: 'تعذر حفظ التعليق' });
      } finally {
        client.release();
      }
    },
  );

  // Pin or unpin a comment (host only)
  router.post('/streams/:streamUid/comments/:commentId/pin', async (req, res) => {
    const commentId = Number(req.params.commentId);
    if (!Number.isSafeInteger(commentId) || commentId <= 0) {
      res.status(400).json({ error: 'معرّف التعليق غير صالح' });
      return;
    }

    const client = await getPool().connect();
    try {
      const user = currentUser(res);
      await client.query('BEGIN');
      const streamRes = await client.query(
        `SELECT s.id, s.room_name
         FROM live_streams s
         JOIN users host ON host.id = s.host_id
         WHERE s.stream_uid = $1 AND host.firebase_uid = $2 AND s.status = 'live'`,
        [req.params.streamUid, user.uid],
      );
      if (!streamRes.rowCount) {
        await client.query('ROLLBACK');
        res.status(403).json({ error: 'المضيف فقط يمكنه تثبيت التعليقات' });
        return;
      }

      const streamId = Number(streamRes.rows[0].id);
      const roomName = String(streamRes.rows[0].room_name);
      const targetRes = await client.query(
        `SELECT c.id, c.is_pinned, c.text, c.created_at, c.is_gift, c.gift_id,
                u.firebase_uid AS user_uid, u.username, u.display_name, u.photo_url,
                (u.id = s.host_id) AS is_host
         FROM live_stream_comments c
         JOIN live_streams s ON s.id = c.stream_id
         JOIN users u ON u.id = c.user_id
         WHERE c.id = $1 AND c.stream_id = $2`,
        [commentId, streamId],
      );
      if (!targetRes.rowCount) {
        await client.query('ROLLBACK');
        res.status(404).json({ error: 'التعليق غير موجود' });
        return;
      }

      const nextPinned = !Boolean(targetRes.rows[0].is_pinned);
      await client.query(
        'UPDATE live_stream_comments SET is_pinned = FALSE WHERE stream_id = $1',
        [streamId],
      );
      if (nextPinned) {
        await client.query(
          'UPDATE live_stream_comments SET is_pinned = TRUE WHERE id = $1',
          [commentId],
        );
      }
      await client.query('COMMIT');

      const pinnedComment = nextPinned
        ? { ...targetRes.rows[0], is_pinned: true }
        : null;

      await broadcastLiveRoomEvent(roomName, 'tokfxe_comment_pin', {
        streamUid: req.params.streamUid,
        pinnedComment,
      });

      res.json({ pinnedComment });
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      res.status(500).json({ error: 'تعذر تحديث تثبيت التعليق' });
    } finally {
      client.release();
    }
  });

  // Server-backed live likes
  router.post(
    '/streams/:streamUid/like',
    userRateLimit({ scope: 'live-likes', maxRequests: 60, windowMs: 60_000 }),
    async (req, res) => {
      const parsed = likeSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: 'عدد الإعجابات غير صالح (يسمح من 1 إلى 10).' });
        return;
      }
      const count = parsed.data.count;

      try {
        const user = currentUser(res);
        const result = await getPool().query(
          `UPDATE live_streams s
           SET likes_count = likes_count + $1
           FROM users u
           WHERE s.stream_uid = $2
             AND s.status = 'live'
             AND u.firebase_uid = $3
             AND NOT EXISTS (
               SELECT 1 FROM live_stream_bans b
               WHERE b.stream_id = s.id AND b.user_id = u.id
             )
           RETURNING s.likes_count, s.room_name`,
          [count, req.params.streamUid, user.uid],
        );
        if (!result.rowCount) {
          res.status(404).json({ error: 'تعذر تسجيل الإعجاب على هذا البث' });
          return;
        }

        const likesCount = Number(result.rows[0].likes_count) || 0;
        await broadcastLiveRoomEvent(String(result.rows[0].room_name), 'tokfxe_like', {
          streamUid: req.params.streamUid,
          likesCount,
        });

        res.json({ likesCount });
      } catch {
        res.status(500).json({ error: 'تعذر تحديث الإعجابات' });
      }
    },
  );

  // Create live poll (host only)
  router.post('/streams/:streamUid/polls', async (req, res) => {
    const parsed = createPollSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'بيانات التصويت غير صالحة (يجب سؤال وخيارين على الأقل).' });
      return;
    }

    const client = await getPool().connect();
    try {
      const user = currentUser(res);
      await client.query('BEGIN');
      const streamRes = await client.query(
        `SELECT s.id, s.room_name, s.allow_polls, host.id AS host_user_id
         FROM live_streams s
         JOIN users host ON host.id = s.host_id
         WHERE s.stream_uid = $1 AND host.firebase_uid = $2 AND s.status = 'live'
         FOR UPDATE`,
        [req.params.streamUid, user.uid],
      );

      if (!streamRes.rowCount) {
        await client.query('ROLLBACK');
        res.status(403).json({ error: 'المضيف فقط يمكنه إنشاء تصويت مباشر' });
        return;
      }

      if (!streamRes.rows[0].allow_polls) {
        await client.query('ROLLBACK');
        res.status(403).json({ error: 'المضيف أوقف التصويت في هذا البث حالياً' });
        return;
      }

      const streamId = Number(streamRes.rows[0].id);
      const hostUserId = Number(streamRes.rows[0].host_user_id);
      const roomName = String(streamRes.rows[0].room_name);

      await client.query(
        `UPDATE live_stream_polls
         SET status = 'closed', closed_at = COALESCE(closed_at, NOW())
         WHERE stream_id = $1 AND status = 'active'`,
        [streamId],
      );

      const pollUid = randomUUID();
      const options: PollOptionRow[] = parsed.data.options.map((label, idx) => ({
        id: `opt_${idx + 1}`,
        label,
      }));
      const endsAt = new Date(Date.now() + parsed.data.durationSeconds * 1000).toISOString();

      await client.query(
        `INSERT INTO live_stream_polls (poll_uid, stream_id, created_by_user_id, question, options, status, ends_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, 'active', $6)`,
        [pollUid, streamId, hostUserId, parsed.data.question, JSON.stringify(options), endsAt],
      );

      await client.query('COMMIT');

      const poll = await buildPollPayload(streamId, hostUserId);
      if (poll) {
        await broadcastLiveRoomEvent(roomName, 'tokfxe_poll', {
          streamUid: req.params.streamUid,
          poll,
        });
      }

      res.status(201).json({ poll });
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      res.status(500).json({ error: 'تعذر إنشاء التصويت المباشر' });
    } finally {
      client.release();
    }
  });

  // Vote on an active live poll (serialized with poll closure; one vote per authenticated user)
  router.post(
    '/streams/:streamUid/polls/:pollUid/vote',
    userRateLimit({ scope: 'live-poll-vote', maxRequests: 20, windowMs: 60_000 }),
    async (req, res) => {
      const parsed = votePollSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'خيار التصويت غير صالح' });
        return;
      }

      const client = await getPool().connect();
      let transactionOpen = false;
      let streamId = 0;
      let userId = 0;
      let roomName = '';
      try {
        const user = currentUser(res);
        await client.query('BEGIN');
        transactionOpen = true;
        const lookup = await client.query(
          `SELECT p.id AS poll_id, p.stream_id, p.options, p.status, p.ends_at,
                  s.room_name, s.status AS stream_status, s.allow_polls, u.id AS user_id
           FROM live_stream_polls p
           JOIN live_streams s ON s.id = p.stream_id
           JOIN users u ON u.firebase_uid = $3
           WHERE s.stream_uid = $1 AND p.poll_uid = $2
           FOR UPDATE OF p, s`,
          [req.params.streamUid, req.params.pollUid, user.uid],
        );

        if (!lookup.rowCount || lookup.rows[0].stream_status !== 'live') {
          await client.query('ROLLBACK');
          transactionOpen = false;
          res.status(404).json({ error: 'التصويت غير موجود أو انتهى البث' });
          return;
        }

        const row = lookup.rows[0];
        if (!row.allow_polls) {
          await client.query('ROLLBACK');
          transactionOpen = false;
          res.status(403).json({ error: 'المضيف أوقف التصويت في هذا البث حالياً' });
          return;
        }
        const banRes = await client.query(
          'SELECT 1 FROM live_stream_bans WHERE stream_id = $1 AND user_id = $2',
          [row.stream_id, row.user_id],
        );
        if (banRes.rowCount) {
          await client.query('ROLLBACK');
          transactionOpen = false;
          res.status(403).json({ error: 'لا يمكنك التصويت لأنك محظور من هذا البث' });
          return;
        }

        if (row.status !== 'active' || (row.ends_at && new Date(row.ends_at).getTime() <= Date.now())) {
          await client.query('ROLLBACK');
          transactionOpen = false;
          res.status(409).json({ error: 'انتهى وقت هذا التصويت' });
          return;
        }

        const options = Array.isArray(row.options) ? (row.options as PollOptionRow[]) : [];
        if (!options.some((opt) => opt.id === parsed.data.optionId)) {
          await client.query('ROLLBACK');
          transactionOpen = false;
          res.status(400).json({ error: 'خيار التصويت غير موجود' });
          return;
        }

        const voteInsert = await client.query(
          `INSERT INTO live_poll_votes (poll_id, user_id, option_id)
           VALUES ($1, $2, $3)
           ON CONFLICT (poll_id, user_id) DO NOTHING
           RETURNING option_id`,
          [row.poll_id, row.user_id, parsed.data.optionId],
        );

        if (!voteInsert.rowCount) {
          await client.query('ROLLBACK');
          transactionOpen = false;
          res.status(409).json({ error: 'لقد صوّت في هذا الاستطلاع مسبقاً' });
          return;
        }

        streamId = Number(row.stream_id);
        userId = Number(row.user_id);
        roomName = String(row.room_name);
        await client.query('COMMIT');
        transactionOpen = false;

        const poll = await buildPollPayload(streamId, userId);
        if (poll) {
          await broadcastLiveRoomEvent(roomName, 'tokfxe_poll', {
            streamUid: req.params.streamUid,
            poll: { ...poll, myVoteOptionId: null },
          });
        }

        res.json({ poll });
      } catch {
        if (transactionOpen) await client.query('ROLLBACK').catch(() => undefined);
        res.status(500).json({ error: 'تعذر تسجيل صوتك' });
      } finally {
        client.release();
      }
    },
  );

  // Close live poll (host only)
  router.post('/streams/:streamUid/polls/:pollUid/close', async (req, res) => {
    try {
      const user = currentUser(res);
      const result = await getPool().query(
        `UPDATE live_stream_polls p
         SET status = 'closed', closed_at = NOW()
         FROM live_streams s
         JOIN users host ON host.id = s.host_id
         WHERE p.stream_id = s.id
           AND s.stream_uid = $1
           AND p.poll_uid = $2
           AND host.firebase_uid = $3
         RETURNING s.id AS stream_id, s.room_name, host.id AS host_user_id`,
        [req.params.streamUid, req.params.pollUid, user.uid],
      );

      if (!result.rowCount) {
        res.status(403).json({ error: 'المضيف فقط يمكنه إغلاق التصويت' });
        return;
      }

      const poll = await buildPollPayload(
        Number(result.rows[0].stream_id),
        Number(result.rows[0].host_user_id),
      );
      if (poll) {
        await broadcastLiveRoomEvent(String(result.rows[0].room_name), 'tokfxe_poll', {
          streamUid: req.params.streamUid,
          poll: { ...poll, myVoteOptionId: null },
        });
      }

      res.json({ poll });
    } catch {
      res.status(500).json({ error: 'تعذر إغلاق التصويت' });
    }
  });

  // Viewer requests to join as a guest
  router.post('/streams/:streamUid/guests/request', async (req, res) => {
    try {
      const user = currentUser(res);
      const infoRes = await getPool().query(
        `SELECT s.id AS stream_id, s.room_name, s.host_id, s.status, s.allow_guest_requests,
                u.id AS user_id
         FROM live_streams s
         JOIN users u ON u.firebase_uid = $2
         WHERE s.stream_uid = $1`,
        [req.params.streamUid, user.uid],
      );

      if (!infoRes.rowCount || infoRes.rows[0].status !== 'live') {
        res.status(404).json({ error: 'البث غير موجود أو انتهى' });
        return;
      }

      const info = infoRes.rows[0];
      if (Number(info.host_id) === Number(info.user_id)) {
        res.status(400).json({ error: 'أنت مضيف هذا البث بالفعل' });
        return;
      }
      if (!info.allow_guest_requests) {
        res.status(403).json({ error: 'المضيف لا يستقبل طلبات الضيوف حالياً' });
        return;
      }

      const banRes = await getPool().query(
        'SELECT 1 FROM live_stream_bans WHERE stream_id = $1 AND user_id = $2',
        [info.stream_id, info.user_id],
      );
      if (banRes.rowCount) {
        res.status(403).json({ error: 'تم حظرك من هذا البث' });
        return;
      }

      await getPool().query(
        `INSERT INTO live_stream_guests (stream_id, user_id, direction, status)
         VALUES ($1, $2, 'request', 'pending')
         ON CONFLICT (stream_id, user_id) DO UPDATE SET
           direction = CASE WHEN live_stream_guests.status = 'accepted' THEN live_stream_guests.direction ELSE 'request' END,
           status = CASE WHEN live_stream_guests.status = 'accepted' THEN 'accepted' ELSE 'pending' END,
           updated_at = NOW()`,
        [info.stream_id, info.user_id],
      );

      const guests = await listStreamGuests(Number(info.stream_id));
      await broadcastLiveRoomEvent(String(info.room_name), 'tokfxe_guest', {
        streamUid: req.params.streamUid,
        guests,
      });

      res.status(201).json({ guests });
    } catch {
      res.status(500).json({ error: 'تعذر إرسال طلب الانضمام كضيف' });
    }
  });

  // Host invites a user to join as guest
  router.post('/streams/:streamUid/guests/invite', async (req, res) => {
    const parsed = guestTargetSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'معرّف الضيف غير صالح' });
      return;
    }

    try {
      const user = currentUser(res);
      const streamRes = await getPool().query(
        `SELECT s.id AS stream_id, s.room_name, host.id AS host_user_id, target.id AS target_user_id
         FROM live_streams s
         JOIN users host ON host.id = s.host_id
         JOIN users target ON target.firebase_uid = $3
         WHERE s.stream_uid = $1 AND host.firebase_uid = $2 AND s.status = 'live'`,
        [req.params.streamUid, user.uid, parsed.data.targetUid],
      );

      if (!streamRes.rowCount) {
        res.status(403).json({ error: 'تعذر إرسال الدعوة: تحقق من صلاحيات المضيف ووجود الحساب' });
        return;
      }

      const row = streamRes.rows[0];
      if (Number(row.host_user_id) === Number(row.target_user_id)) {
        res.status(400).json({ error: 'لا يمكن دعوة المضيف نفسه كضيف' });
        return;
      }

      await getPool().query(
        `INSERT INTO live_stream_guests (stream_id, user_id, direction, status)
         VALUES ($1, $2, 'invite', 'pending')
         ON CONFLICT (stream_id, user_id) DO UPDATE SET
           direction = CASE
             WHEN live_stream_guests.status = 'accepted' THEN live_stream_guests.direction
             ELSE 'invite'
           END,
           status = CASE
             WHEN live_stream_guests.status = 'accepted' THEN 'accepted'
             ELSE 'pending'
           END,
           updated_at = NOW()`,
        [row.stream_id, row.target_user_id],
      );

      const guests = await listStreamGuests(Number(row.stream_id));
      await broadcastLiveRoomEvent(String(row.room_name), 'tokfxe_guest', {
        streamUid: req.params.streamUid,
        guests,
      });

      res.status(201).json({ guests });
    } catch {
      res.status(500).json({ error: 'تعذر دعوة الضيف' });
    }
  });

  // Accept only a pending guest request/invitation while holding a row lock.
  router.post('/streams/:streamUid/guests/:targetUid/accept', async (req, res) => {
    const client = await getPool().connect();
    let transactionOpen = false;
    let transactionCommitted = false;
    let publishGranted = false;
    let grantedRow: Record<string, unknown> | undefined;
    try {
      const user = currentUser(res);
      const targetUid = String(req.params.targetUid || '').trim();

      await client.query('BEGIN');
      transactionOpen = true;
      const lookup = await client.query(
        `SELECT s.id AS stream_id, s.room_name, s.status, host.firebase_uid AS host_uid,
                g.direction, g.status AS guest_status,
                target.id AS target_user_id, target.username, target.display_name, target.photo_url
         FROM live_streams s
         JOIN users host ON host.id = s.host_id
         JOIN users target ON target.firebase_uid = $2
         JOIN live_stream_guests g ON g.stream_id = s.id AND g.user_id = target.id
         WHERE s.stream_uid = $1
         FOR UPDATE OF g`,
        [req.params.streamUid, targetUid],
      );

      if (!lookup.rowCount || lookup.rows[0].status !== 'live') {
        await client.query('ROLLBACK');
        transactionOpen = false;
        res.status(404).json({ error: 'طلب الضيف غير موجود أو انتهى البث' });
        return;
      }

      const row = lookup.rows[0];
      if (row.guest_status !== 'pending') {
        await client.query('ROLLBACK');
        transactionOpen = false;
        res.status(409).json({ error: 'هذه الدعوة لم تعد معلّقة أو سبق التعامل معها', code: 'GUEST_INVITE_NOT_PENDING' });
        return;
      }

      const ban = await client.query(
        'SELECT 1 FROM live_stream_bans WHERE stream_id = $1 AND user_id = $2',
        [row.stream_id, row.target_user_id],
      );
      if (ban.rowCount) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        res.status(403).json({ error: 'لا يمكن قبول الضيف لأنه محظور من هذا البث', code: 'BANNED_FROM_STREAM' });
        return;
      }
      const isHost = row.host_uid === user.uid;
      const isTarget = targetUid === user.uid;
      if (!(isHost || (isTarget && row.direction === 'invite'))) {
        await client.query('ROLLBACK');
        transactionOpen = false;
        res.status(403).json({ error: 'غير مصرح لك بقبول هذه الدعوة' });
        return;
      }

      grantedRow = row as Record<string, unknown>;
      await updateLiveKitParticipantPublishPermission({
        roomName: String(row.room_name),
        userId: Number(row.target_user_id),
        firebaseUid: targetUid,
        username: String(row.username),
        displayName: String(row.display_name || row.username),
        photoUrl: row.photo_url ? String(row.photo_url) : '',
        streamUid: req.params.streamUid,
        canPublish: true,
      });
      publishGranted = true;

      const updated = await client.query(
        `UPDATE live_stream_guests
         SET status = 'accepted', updated_at = NOW()
         WHERE stream_id = $1 AND user_id = $2 AND status = 'pending'`,
        [row.stream_id, row.target_user_id],
      );
      if (updated.rowCount !== 1) {
        throw new Error('Guest invite state changed during acceptance');
      }
      await client.query('COMMIT');
      transactionOpen = false;
      transactionCommitted = true;

      const guests = await listStreamGuests(Number(row.stream_id));
      await broadcastLiveRoomEvent(String(row.room_name), 'tokfxe_guest', {
        streamUid: req.params.streamUid,
        guests,
      });
      res.json({ accepted: true, guests });
    } catch (error) {
      if (transactionOpen) {
        await client.query('ROLLBACK').catch(() => undefined);
        transactionOpen = false;
      }
      if (transactionCommitted) {
        logger.warn('Guest acceptance committed but post-commit notification failed', {
          streamUid: req.params.streamUid,
          targetUid: String(req.params.targetUid || ''),
          error: error instanceof Error ? error.message : 'UNKNOWN',
        });
        res.json({ accepted: true });
        return;
      }
      if (publishGranted && grantedRow) {
        await updateLiveKitParticipantPublishPermission({
          roomName: String(grantedRow.room_name),
          userId: Number(grantedRow.target_user_id),
          firebaseUid: String(req.params.targetUid || ''),
          username: String(grantedRow.username),
          displayName: String(grantedRow.display_name || grantedRow.username),
          photoUrl: grantedRow.photo_url ? String(grantedRow.photo_url) : '',
          streamUid: req.params.streamUid,
          canPublish: false,
        }).catch(() => undefined);
      }
      res.status(500).json({ error: 'تعذر قبول الضيف' });
    } finally {
      client.release();
    }
  });

  // Remove/reject guest (host or self) + revoke LiveKit publish permission
  router.post('/streams/:streamUid/guests/:targetUid/remove', async (req, res) => {
    try {
      const user = currentUser(res);
      const targetUid = String(req.params.targetUid || '').trim();

      const lookup = await getPool().query(
        `SELECT s.id AS stream_id, s.room_name, host.firebase_uid AS host_uid,
                target.id AS target_user_id, target.username, target.display_name, target.photo_url
         FROM live_streams s
         JOIN users host ON host.id = s.host_id
         JOIN users target ON target.firebase_uid = $2
         WHERE s.stream_uid = $1`,
        [req.params.streamUid, targetUid],
      );

      if (!lookup.rowCount) {
        res.status(404).json({ error: 'البث أو الضيف غير موجود' });
        return;
      }

      const row = lookup.rows[0];
      if (row.host_uid !== user.uid && targetUid !== user.uid) {
        res.status(403).json({ error: 'غير مصرح لك بإزالة هذا الضيف' });
        return;
      }

      await getPool().query(
        `UPDATE live_stream_guests
         SET status = 'removed', updated_at = NOW()
         WHERE stream_id = $1 AND user_id = $2`,
        [row.stream_id, row.target_user_id],
      );

      try {
        await kickLiveKitParticipant(String(row.room_name), Number(row.target_user_id));
      } catch (error) {
        logger.error('Guest removal persisted but LiveKit removal failed', {
          streamUid: req.params.streamUid,
          targetUid,
          error: error instanceof Error ? error.message : 'UNKNOWN',
        });
        res.status(503).json({ removed: true, cleanupPending: true });
        return;
      }

      const guests = await listStreamGuests(Number(row.stream_id));
      await broadcastLiveRoomEvent(String(row.room_name), 'tokfxe_guest', {
        streamUid: req.params.streamUid,
        guests,
      });

      res.json({ removed: true, guests });
    } catch {
      res.status(500).json({ error: 'تعذر إزالة الضيف' });
    }
  });

  // Ban user from live stream (host only)
  router.post('/streams/:streamUid/bans', async (req, res) => {
    const parsed = banSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'بيانات الحظر غير صالحة' });
      return;
    }

    try {
      const user = currentUser(res);
      const lookup = await getPool().query(
        `SELECT s.id AS stream_id, s.room_name, host.id AS host_user_id, target.id AS target_user_id
         FROM live_streams s
         JOIN users host ON host.id = s.host_id
         JOIN users target ON target.firebase_uid = $3
         WHERE s.stream_uid = $1 AND host.firebase_uid = $2`,
        [req.params.streamUid, user.uid, parsed.data.targetUid],
      );

      if (!lookup.rowCount) {
        res.status(403).json({ error: 'المضيف فقط يمكنه حظر المستخدمين من البث' });
        return;
      }

      const row = lookup.rows[0];
      if (Number(row.host_user_id) === Number(row.target_user_id)) {
        res.status(400).json({ error: 'لا يمكن حظر المضيف' });
        return;
      }

      await getPool().query(
        `INSERT INTO live_stream_bans (stream_id, user_id, banned_by_user_id, reason)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (stream_id, user_id) DO UPDATE SET reason = EXCLUDED.reason`,
        [row.stream_id, row.target_user_id, row.host_user_id, parsed.data.reason],
      );
      await getPool().query(
        `UPDATE live_stream_guests SET status = 'removed', updated_at = NOW()
         WHERE stream_id = $1 AND user_id = $2`,
        [row.stream_id, row.target_user_id],
      );

      try {
        await kickLiveKitParticipant(String(row.room_name), Number(row.target_user_id));
      } catch (error) {
        logger.error('Ban persisted but LiveKit participant removal failed', {
          streamUid: req.params.streamUid,
          targetUid: parsed.data.targetUid,
          error: error instanceof Error ? error.message : 'UNKNOWN',
        });
        res.status(503).json({ banned: true, cleanupPending: true, targetUid: parsed.data.targetUid });
        return;
      }
      await broadcastLiveRoomEvent(String(row.room_name), 'tokfxe_ban', {
        streamUid: req.params.streamUid,
        bannedUid: parsed.data.targetUid,
      });

      res.status(201).json({ banned: true, targetUid: parsed.data.targetUid });
    } catch {
      res.status(500).json({ error: 'تعذر حظر المستخدم من البث' });
    }
  });

  // Report live stream / comment / participant
  router.post(
    '/streams/:streamUid/reports',
    userRateLimit({ scope: 'live-reports', maxRequests: 5, windowMs: 60_000 }),
    async (req, res) => {
    const parsed = reportSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'بيانات البلاغ غير صالحة' });
      return;
    }

    try {
      const user = currentUser(res);
      const lookup = await getPool().query(
        `SELECT s.id AS stream_id, reporter.id AS reporter_user_id,
                (SELECT id FROM users WHERE firebase_uid = $3 LIMIT 1) AS target_user_id
         FROM live_streams s
         JOIN users reporter ON reporter.firebase_uid = $2
         WHERE s.stream_uid = $1`,
        [req.params.streamUid, user.uid, parsed.data.targetUid ?? null],
      );

      if (!lookup.rowCount) {
        res.status(404).json({ error: 'البث غير موجود' });
        return;
      }

      const row = lookup.rows[0];
      if (parsed.data.targetUid && !row.target_user_id) {
        res.status(404).json({ error: 'الحساب المُبلّغ عنه غير موجود' });
        return;
      }
      if (parsed.data.commentId) {
        const comment = await getPool().query(
          'SELECT 1 FROM live_stream_comments WHERE id = $1 AND stream_id = $2',
          [parsed.data.commentId, row.stream_id],
        );
        if (!comment.rowCount) {
          res.status(400).json({ error: 'التعليق لا ينتمي إلى هذا البث', code: 'COMMENT_STREAM_MISMATCH' });
          return;
        }
      }
      await getPool().query(
        `INSERT INTO live_stream_reports (stream_id, reporter_user_id, target_user_id, comment_id, reason, details)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          row.stream_id,
          row.reporter_user_id,
          row.target_user_id ?? null,
          parsed.data.commentId ?? null,
          parsed.data.reason,
          parsed.data.details,
        ],
      );

      res.status(201).json({ reported: true });
    } catch {
      res.status(500).json({ error: 'تعذر تسجيل البلاغ' });
    }
  });

  return router;
}
