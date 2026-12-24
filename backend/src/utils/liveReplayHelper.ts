import {
  EgressClient,
  EncodedFileOutput,
  S3Upload,
} from 'livekit-server-sdk';
import type { LiveKitEnvConfig } from './liveKitHelper.js';

export interface LiveReplayConfig {
  bucket: string;
  region: string;
  accessKey: string;
  secretKey: string;
  endpoint?: string;
  forcePathStyle: boolean;
}

export interface StartedLiveReplay {
  egressId: string;
  objectKey: string;
}

export function getLiveReplayConfig(): LiveReplayConfig | null {
  if (process.env.LIVEKIT_EGRESS_ENABLED?.trim().toLowerCase() !== 'true') return null;

  const bucket = process.env.LIVEKIT_EGRESS_S3_BUCKET?.trim();
  const region = process.env.LIVEKIT_EGRESS_S3_REGION?.trim();
  const accessKey = process.env.LIVEKIT_EGRESS_S3_ACCESS_KEY?.trim();
  const secretKey = process.env.LIVEKIT_EGRESS_S3_SECRET_KEY?.trim();
  const endpoint = process.env.LIVEKIT_EGRESS_S3_ENDPOINT?.trim();

  if (!bucket || !region || !accessKey || !secretKey) return null;

  return {
    bucket,
    region,
    accessKey,
    secretKey,
    ...(endpoint ? { endpoint } : {}),
    forcePathStyle: process.env.LIVEKIT_EGRESS_S3_FORCE_PATH_STYLE?.trim().toLowerCase() === 'true',
  };
}

function createEgressClient(config: LiveKitEnvConfig): EgressClient {
  return new EgressClient(config.apiUrl, config.apiKey, config.apiSecret);
}

/**
 * Starts an MP4 room-composite recording. This is intentionally optional:
 * a missing Egress/storage configuration must never prevent a live stream.
 */
export async function startLiveReplayRecording(params: {
  liveKit: LiveKitEnvConfig;
  roomName: string;
  streamUid: string;
}): Promise<StartedLiveReplay | null> {
  const storage = getLiveReplayConfig();
  if (!storage) return null;

  const objectKey = `replays/${params.streamUid}/recording-${Date.now()}.mp4`;
  const file = new EncodedFileOutput({
    filepath: objectKey,
    output: {
      case: 's3',
      value: new S3Upload({
        accessKey: storage.accessKey,
        secret: storage.secretKey,
        bucket: storage.bucket,
        region: storage.region,
        ...(storage.endpoint ? { endpoint: storage.endpoint } : {}),
        forcePathStyle: storage.forcePathStyle,
      }),
    },
  });

  const info = await createEgressClient(params.liveKit).startRoomCompositeEgress(
    params.roomName,
    { file },
  );

  if (!info.egressId) throw new Error('LiveKit Egress did not return an egress ID.');
  return { egressId: info.egressId, objectKey };
}

export async function stopLiveReplayRecording(params: {
  liveKit: LiveKitEnvConfig;
  egressId: string;
}): Promise<void> {
  await createEgressClient(params.liveKit).stopEgress(params.egressId);
}
