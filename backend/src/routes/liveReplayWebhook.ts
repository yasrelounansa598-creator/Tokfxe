import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { EgressStatus, WebhookReceiver } from 'livekit-server-sdk';
import { getPool } from '../db/pool.js';
import { getLiveKitConfig } from '../utils/liveKitHelper.js';
import { logger } from '../utils/logger.js';

export function createLiveReplayWebhookRouter(): Router {
  const router = Router();
  router.use(rateLimit({
    windowMs: 60_000,
    limit: 300,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  }));

  router.post('/', async (req, res) => {
    const config = getLiveKitConfig();
    if (!config) {
      res.status(503).json({ error: 'LiveKit webhook verification is not configured' });
      return;
    }

    if (!Buffer.isBuffer(req.body)) {
      res.status(400).json({ error: 'Expected raw LiveKit webhook body' });
      return;
    }

    try {
      const receiver = new WebhookReceiver(config.apiKey, config.apiSecret);
      const event = await receiver.receive(
        req.body.toString('utf8'),
        req.header('Authorization') ?? '',
      );
      const info = event.egressInfo;
      if (event.event !== 'egress_ended' || !info?.egressId) {
        res.status(200).json({ received: true, ignored: true });
        return;
      }

      if (info.status === EgressStatus.EGRESS_COMPLETE) {
        await getPool().query(
          `UPDATE live_stream_replays
           SET egress_id = COALESCE(egress_id, $1),
               status = 'completed', completed_at = NOW(), ended_at = COALESCE(ended_at, NOW()),
               failure_reason = '', updated_at = NOW()
           WHERE status IN ('starting', 'active', 'stopping')
             AND (egress_id = $1 OR (egress_id IS NULL AND stream_uid = (
               SELECT stream_uid FROM live_streams WHERE room_name = $2 LIMIT 1
             )))`,
          [info.egressId, info.roomName ?? null],
        );
      } else if (
        info.status === EgressStatus.EGRESS_FAILED ||
        info.status === EgressStatus.EGRESS_ABORTED
      ) {
        await getPool().query(
          `UPDATE live_stream_replays
           SET egress_id = COALESCE(egress_id, $1),
               status = 'failed', ended_at = COALESCE(ended_at, NOW()),
               failure_reason = 'LiveKit Egress ended without a completed recording.',
               updated_at = NOW()
           WHERE status IN ('starting', 'active', 'stopping')
             AND (egress_id = $1 OR (egress_id IS NULL AND stream_uid = (
               SELECT stream_uid FROM live_streams WHERE room_name = $2 LIMIT 1
             )))`,
          [info.egressId, info.roomName ?? null],
        );
      }

      res.status(200).json({ received: true });
    } catch (error) {
      logger.warn('Rejected or failed to process LiveKit replay webhook', {
        error: error instanceof Error ? error.message : 'UNKNOWN',
      });
      res.status(401).json({ error: 'Invalid LiveKit webhook' });
    }
  });

  return router;
}
