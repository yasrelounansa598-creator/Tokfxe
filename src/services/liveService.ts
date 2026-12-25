import type { User } from 'firebase/auth';
import type { LiveGuestEntry, LivePoll, LiveStreamSettings, PlayTogetherMode } from '../types';

export interface LiveStreamRecord {
  stream_uid: string;
  title: string;
  category: string;
  cover_url?: string;
  viewers_count: number | string;
  likes_count: number | string;
  diamonds_count?: number | string;
  started_at: string;
  username: string;
  display_name: string;
  photo_url: string | null;
  host_uid: string;
  allow_comments?: boolean;
  comments_followers_only?: boolean;
  slow_mode_seconds?: number;
  allow_gifts?: boolean;
  allow_guest_requests?: boolean;
  allow_polls?: boolean;
  allow_screen_share?: boolean;
  play_together_mode?: PlayTogetherMode;
}

export interface LiveStreamAccess {
  streamUid: string;
  roomName: string;
  serverUrl: string;
  token: string;
  role: 'host' | 'guest' | 'viewer';
  settings?: LiveStreamSettings;
}

export interface LiveCommentRecord {
  id: string | number;
  text: string;
  created_at: string;
  user_uid?: string;
  username: string;
  display_name: string;
  photo_url: string | null;
  is_host?: boolean;
  is_pinned?: boolean;
  is_gift?: boolean;
  gift_id?: string | null;
}

export interface LiveStreamStateSnapshot {
  stream: {
    streamUid: string;
    title: string;
    category: string;
    coverUrl: string;
    status: 'live' | 'ended';
    viewersCount: number;
    likesCount: number;
    diamondsCount: number;
    hostUid: string;
    hostUsername: string;
    hostDisplayName: string;
    hostPhotoUrl: string | null;
    settings: LiveStreamSettings;
  };
  activePoll: LivePoll | null;
  guests: LiveGuestEntry[];
  pinnedComment: LiveCommentRecord | null;
}

const apiBaseUrl = (): string => {
  const value = import.meta.env.VITE_TOKFXE_API_URL?.trim();
  return value ? value.replace(/\/+$/, '') : '';
};

async function authenticatedRequest<T>(
  user: User,
  path: string,
  method: 'GET' | 'POST' | 'PATCH' = 'GET',
  body?: unknown,
): Promise<T> {
  const idToken = await user.getIdToken();
  const response = await fetch(`${apiBaseUrl()}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  const payload = (await response.json().catch(() => null)) as
    | { error?: string | { message?: string; code?: string } }
    | T
    | null;

  if (!response.ok) {
    const errorValue = (payload as { error?: string | { message?: string } } | null)?.error;
    const message = typeof errorValue === 'string' ? errorValue : errorValue?.message;
    throw new Error(message || `تعذر الاتصال بخادم البث (HTTP ${response.status}).`);
  }

  if (payload === null) throw new Error('استجابة خادم البث غير صالحة.');
  return payload as T;
}

export async function revokeAllSessions(user: User): Promise<void> {
  await authenticatedRequest<{ revoked: boolean }>(user, '/api/auth/sessions/revoke', 'POST', {});
}

export async function syncLiveAccount(user: User): Promise<void> {
  await authenticatedRequest<{ synced: boolean }>(user, '/api/users/sync', 'POST');
}

export async function fetchActiveLiveStreams(user: User): Promise<LiveStreamRecord[]> {
  const result = await authenticatedRequest<{ streams: LiveStreamRecord[] }>(
    user,
    '/api/live/streams',
  );
  return Array.isArray(result.streams) ? result.streams : [];
}

export async function createLiveStream(
  user: User,
  input: {
    title: string;
    category: string;
    coverUrl?: string;
    isPrivate: boolean;
    settings?: Partial<LiveStreamSettings>;
  },
): Promise<LiveStreamAccess> {
  await syncLiveAccount(user);
  return authenticatedRequest<LiveStreamAccess>(user, '/api/live/streams', 'POST', {
    title: input.title,
    category: input.category,
    coverUrl: input.coverUrl ?? '',
    isPrivate: input.isPrivate,
    ...(input.settings ?? {}),
  });
}

export async function fetchLiveStreamState(
  user: User,
  streamUid: string,
): Promise<LiveStreamStateSnapshot> {
  return authenticatedRequest<LiveStreamStateSnapshot>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/state`,
  );
}

export async function updateLiveStreamSettings(
  user: User,
  streamUid: string,
  settings: Partial<LiveStreamSettings>,
): Promise<LiveStreamSettings> {
  const res = await authenticatedRequest<{ settings: LiveStreamSettings }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/settings`,
    'PATCH',
    settings,
  );
  return res.settings;
}

export async function getLiveStreamAccess(
  user: User,
  streamUid: string,
): Promise<LiveStreamAccess> {
  await syncLiveAccount(user);
  return authenticatedRequest<LiveStreamAccess>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/token`,
    'POST',
    {},
  );
}

export async function closeLiveStream(user: User, streamUid: string): Promise<void> {
  await authenticatedRequest<{ ended: boolean }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/end`,
    'POST',
    {},
  );
}

export type LiveReplayStatus = 'disabled' | 'starting' | 'active' | 'stopping' | 'completed' | 'failed';

export async function fetchLiveReplayStatus(
  user: User,
  streamUid: string,
): Promise<{
  status: LiveReplayStatus;
  available: boolean;
  playbackUrl: string | null;
  playbackUrlExpiresAt: string | null;
}> {
  return authenticatedRequest<{
    status: LiveReplayStatus;
    available: boolean;
    playbackUrl: string | null;
    playbackUrlExpiresAt: string | null;
  }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/replay`,
  );
}


export interface LiveReplayRecord {
  streamUid: string;
  title: string;
  coverUrl: string;
  playbackUrl: string;
  playbackUrlExpiresAt: string;
  startedAt: string | null;
  endedAt: string | null;
  completedAt: string | null;
}

export async function fetchLiveReplays(user: User): Promise<LiveReplayRecord[]> {
  const result = await authenticatedRequest<{ replays: LiveReplayRecord[] }>(
    user,
    '/api/live/replays',
  );
  return Array.isArray(result.replays) ? result.replays : [];
}


export async function fetchLiveComments(
  user: User,
  streamUid: string,
): Promise<LiveCommentRecord[]> {
  const result = await authenticatedRequest<{ comments: LiveCommentRecord[] }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/comments`,
  );
  return Array.isArray(result.comments) ? result.comments : [];
}

export async function createLiveComment(
  user: User,
  streamUid: string,
  text: string,
): Promise<LiveCommentRecord> {
  const result = await authenticatedRequest<{ comment: LiveCommentRecord }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/comments`,
    'POST',
    { text },
  );
  return result.comment;
}

export async function pinLiveComment(
  user: User,
  streamUid: string,
  commentId: string,
): Promise<LiveCommentRecord | null> {
  const result = await authenticatedRequest<{ pinnedComment: LiveCommentRecord | null }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/comments/${encodeURIComponent(commentId)}/pin`,
    'POST',
    {},
  );
  return result.pinnedComment;
}

export async function sendLiveStreamLike(
  user: User,
  streamUid: string,
  count = 1,
): Promise<number> {
  const result = await authenticatedRequest<{ likesCount: number }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/like`,
    'POST',
    { count },
  );
  return result.likesCount;
}

export async function createLivePoll(
  user: User,
  streamUid: string,
  input: { question: string; options: string[]; durationSeconds?: number },
): Promise<LivePoll> {
  const result = await authenticatedRequest<{ poll: LivePoll }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/polls`,
    'POST',
    input,
  );
  return result.poll;
}

export async function voteLivePoll(
  user: User,
  streamUid: string,
  pollUid: string,
  optionId: string,
): Promise<LivePoll> {
  const result = await authenticatedRequest<{ poll: LivePoll }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/polls/${encodeURIComponent(pollUid)}/vote`,
    'POST',
    { optionId },
  );
  return result.poll;
}

export async function closeLivePoll(
  user: User,
  streamUid: string,
  pollUid: string,
): Promise<LivePoll> {
  const result = await authenticatedRequest<{ poll: LivePoll }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/polls/${encodeURIComponent(pollUid)}/close`,
    'POST',
    {},
  );
  return result.poll;
}

export async function requestToJoinLiveAsGuest(
  user: User,
  streamUid: string,
): Promise<LiveGuestEntry[]> {
  const result = await authenticatedRequest<{ guests: LiveGuestEntry[] }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/guests/request`,
    'POST',
    {},
  );
  return result.guests;
}

export async function inviteUserToLiveAsGuest(
  user: User,
  streamUid: string,
  targetUid: string,
): Promise<LiveGuestEntry[]> {
  const result = await authenticatedRequest<{ guests: LiveGuestEntry[] }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/guests/invite`,
    'POST',
    { targetUid },
  );
  return result.guests;
}

export async function acceptLiveGuest(
  user: User,
  streamUid: string,
  targetUid: string,
): Promise<LiveGuestEntry[]> {
  const result = await authenticatedRequest<{ guests: LiveGuestEntry[] }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/guests/${encodeURIComponent(targetUid)}/accept`,
    'POST',
    {},
  );
  return result.guests;
}

export async function removeLiveGuest(
  user: User,
  streamUid: string,
  targetUid: string,
): Promise<LiveGuestEntry[]> {
  const result = await authenticatedRequest<{ guests: LiveGuestEntry[] }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/guests/${encodeURIComponent(targetUid)}/remove`,
    'POST',
    {},
  );
  return result.guests;
}

export async function banUserFromLiveStream(
  user: User,
  streamUid: string,
  targetUid: string,
  reason?: string,
): Promise<void> {
  await authenticatedRequest<{ banned: boolean }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/bans`,
    'POST',
    { targetUid, reason },
  );
}

export async function reportLiveStreamTarget(
  user: User,
  streamUid: string,
  input: { targetUid?: string; commentId?: number; reason: string; details?: string },
): Promise<void> {
  await authenticatedRequest<{ reported: boolean }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/reports`,
    'POST',
    input,
  );
}
