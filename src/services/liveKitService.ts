import { Room, createLocalTracks } from 'livekit-client';
import type { User } from 'firebase/auth';

const API_BASE = (import.meta.env.VITE_LIVEKIT_API_URL || 'https://fextok-server.onrender.com').replace(/\/$/, '');

type RoomDetails = {
  roomName: string;
  livekitUrl: string;
};

export type LiveRoomListing = {
  roomName: string;
  title: string;
  category: string;
  type: 'video' | 'audio';
  isPrivate: boolean;
  host: {
    id: string;
    name: string;
    username: string;
    avatar: string;
    isVerified: boolean;
    followersCount: number;
  };
  createdAt?: string;
};

async function request<T>(user: User, path: string, body?: unknown, method = 'POST'): Promise<T> {
  const idToken = await user.getIdToken();
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${idToken}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof payload.error === 'string' ? payload.error : `Live service error (${response.status})`);
  }
  return payload as T;
}

export async function fetchLiveRooms(user: User): Promise<LiveRoomListing[]> {
  const result = await request<{ rooms: LiveRoomListing[] }>(user, '/api/livekit/rooms', undefined, 'GET');
  return result.rooms || [];
}

export async function createLiveRoom(
  user: User,
  details: { title: string; category: string; type: 'video' | 'audio'; isPrivate: boolean; host: LiveRoomListing['host'] },
): Promise<RoomDetails> {
  return request<RoomDetails>(user, '/api/livekit/rooms', details);
}

export async function connectLiveRoom(
  user: User,
  roomName: string,
  publish: boolean,
  mediaType: 'video' | 'audio' = 'video',
): Promise<{ room: Room; mediaStream: MediaStream | null }> {
  const { token, livekitUrl } = await request<{ token: string; livekitUrl: string }>(
    user,
    '/api/livekit/token',
    { roomName },
  );
  const room = new Room({ adaptiveStream: true, dynacast: true });
  try {
    await room.connect(livekitUrl, token, { autoSubscribe: true });
    let mediaStream: MediaStream | null = null;
    if (publish) {
      const tracks = await createLocalTracks({
        audio: true,
        video: mediaType === 'video' ? { facingMode: 'user', resolution: { width: 720, height: 1280 } } : false,
      });
      await room.localParticipant.publishTracks(tracks);
      mediaStream = new MediaStream(tracks.map((track) => track.mediaStreamTrack));
    }
    return { room, mediaStream };
  } catch (error) {
    await room.disconnect();
    throw error;
  }
}

export async function endLiveRoom(user: User, roomName: string): Promise<void> {
  await request<{ ok: boolean }>(user, `/api/livekit/rooms/${encodeURIComponent(roomName)}/end`);
}
