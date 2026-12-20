import {
  AccessToken,
  DataPacket_Kind,
  RoomServiceClient,
  TrackSource,
} from 'livekit-server-sdk';
import { logger } from './logger.js';

export interface LiveKitEnvConfig {
  serverUrl: string;
  apiUrl: string;
  apiKey: string;
  apiSecret: string;
}

export type LiveParticipantRole = 'host' | 'guest' | 'viewer';

const textEncoder = new TextEncoder();

export function getLiveKitConfig(): LiveKitEnvConfig | null {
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

export function createRoomServiceClient(config: LiveKitEnvConfig): RoomServiceClient {
  return new RoomServiceClient(config.apiUrl, config.apiKey, config.apiSecret);
}

export async function issueLiveKitParticipantToken(params: {
  config: LiveKitEnvConfig;
  roomName: string;
  userId: number;
  firebaseUid: string;
  username: string;
  displayName: string;
  photoUrl?: string | null;
  role: LiveParticipantRole;
  streamUid: string;
  allowScreenShare?: boolean;
}): Promise<string> {
  const {
    config,
    roomName,
    userId,
    firebaseUid,
    username,
    displayName,
    photoUrl,
    role,
    streamUid,
    allowScreenShare = true,
  } = params;

  const token = new AccessToken(config.apiKey, config.apiSecret, {
    identity: `u_${userId}`,
    name: displayName || username,
    // Guest tokens are very short-lived to minimize the stale-JWT reconnect
    // window after removal. Every fresh token is gated by accepted membership.
    ttl: role === 'guest' ? '15s' : '15m',
  });

  token.metadata = JSON.stringify({
    role: role === 'guest' ? 'viewer' : role,
    streamUid,
    uid: firebaseUid,
    username,
    displayName: displayName || username,
    photoUrl: photoUrl || '',
  });

  // Guest JWTs are viewer-only. Publishing is granted only after a server-side
  // membership check on the connected participant, so stale JWTs cannot restore it.
  const canPublish = role === 'host';
  const canPublishSources: TrackSource[] =
    role === 'host'
      ? allowScreenShare
        ? [
            TrackSource.CAMERA,
            TrackSource.MICROPHONE,
            TrackSource.SCREEN_SHARE,
            TrackSource.SCREEN_SHARE_AUDIO,
          ]
        : [TrackSource.CAMERA, TrackSource.MICROPHONE]
      : [];

  token.addGrant({
    roomJoin: true,
    room: roomName,
    roomAdmin: role === 'host',
    canPublish,
    canPublishSources,
    canSubscribe: true,
    canPublishData: true,
    canUpdateOwnMetadata: false,
  });

  return token.toJwt();
}

export async function broadcastLiveRoomEvent(
  roomName: string,
  topic: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const config = getLiveKitConfig();
  if (!config) return;

  try {
    const encoded = textEncoder.encode(JSON.stringify(payload));
    await createRoomServiceClient(config).sendData(
      roomName,
      encoded,
      DataPacket_Kind.RELIABLE,
      { topic },
    );
  } catch (error) {
    logger.warn('Failed to broadcast server LiveKit event', {
      roomName,
      topic,
      error: error instanceof Error ? error.message : 'UNKNOWN',
    });
  }
}

export async function updateLiveKitHostScreenSharePermission(params: {
  roomName: string;
  userId: number;
  firebaseUid: string;
  username: string;
  displayName: string;
  photoUrl?: string | null;
  streamUid: string;
  allowScreenShare: boolean;
}): Promise<void> {
  const config = getLiveKitConfig();
  if (!config) {
    throw new Error('LiveKit configuration is required to change active screen-share permissions');
  }

  const {
    roomName,
    userId,
    firebaseUid,
    username,
    displayName,
    photoUrl,
    streamUid,
    allowScreenShare,
  } = params;

  try {
    // LiveKit removes publications whose source is no longer permitted.
    // Keep camera/microphone publishing while excluding both screen-share sources.
    await createRoomServiceClient(config).updateParticipant(roomName, `u_${userId}`, {
      metadata: JSON.stringify({
        role: 'host',
        streamUid,
        uid: firebaseUid,
        username,
        displayName: displayName || username,
        photoUrl: photoUrl || '',
      }),
      permission: {
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
        canPublishSources: allowScreenShare
          ? [
              TrackSource.CAMERA,
              TrackSource.MICROPHONE,
              TrackSource.SCREEN_SHARE,
              TrackSource.SCREEN_SHARE_AUDIO,
            ]
          : [TrackSource.CAMERA, TrackSource.MICROPHONE],
      },
    });
  } catch (error) {
    logger.error('Failed to update LiveKit host screen-share permission', {
      roomName,
      identity: `u_${userId}`,
      allowScreenShare,
      error: error instanceof Error ? error.message : 'UNKNOWN',
    });
    throw error;
  }
}

export async function updateLiveKitParticipantPublishPermissionIfPresent(params: {
  roomName: string;
  userId: number;
  firebaseUid: string;
  username: string;
  displayName: string;
  photoUrl?: string | null;
  streamUid: string;
  canPublish: boolean;
}): Promise<boolean> {
  const config = getLiveKitConfig();
  if (!config) throw new Error('LIVEKIT_NOT_CONFIGURED');
  const participants = await createRoomServiceClient(config).listParticipants(params.roomName);
  if (!participants.some((participant) => participant.identity === `u_${params.userId}`)) {
    return false;
  }
  await updateLiveKitParticipantPublishPermission(params);
  return true;
}

export async function updateLiveKitParticipantPublishPermission(params: {
  roomName: string;
  userId: number;
  firebaseUid: string;
  username: string;
  displayName: string;
  photoUrl?: string | null;
  streamUid: string;
  canPublish: boolean;
}): Promise<void> {
  const config = getLiveKitConfig();
  if (!config) throw new Error('LIVEKIT_NOT_CONFIGURED');

  const {
    roomName,
    userId,
    firebaseUid,
    username,
    displayName,
    photoUrl,
    streamUid,
    canPublish,
  } = params;

  try {
    await createRoomServiceClient(config).updateParticipant(roomName, `u_${userId}`, {
      metadata: JSON.stringify({
        role: canPublish ? 'guest' : 'viewer',
        streamUid,
        uid: firebaseUid,
        username,
        displayName: displayName || username,
        photoUrl: photoUrl || '',
      }),
      permission: {
        canPublish,
        canSubscribe: true,
        canPublishData: true,
        canPublishSources: canPublish ? [TrackSource.CAMERA, TrackSource.MICROPHONE] : [],
      },
    });
  } catch (error) {
    logger.error('Failed to update LiveKit participant permissions', {
      roomName,
      identity: `u_${userId}`,
      canPublish,
      error: error instanceof Error ? error.message : 'UNKNOWN',
    });
    throw error;
  }
}

export async function kickLiveKitParticipant(
  roomName: string,
  userId: number,
): Promise<void> {
  const config = getLiveKitConfig();
  if (!config) return;

  try {
    await createRoomServiceClient(config).removeParticipant(roomName, `u_${userId}`);
  } catch (error) {
    logger.warn('Failed to remove LiveKit participant', {
      roomName,
      identity: `u_${userId}`,
      error: error instanceof Error ? error.message : 'UNKNOWN',
    });
  }
}
