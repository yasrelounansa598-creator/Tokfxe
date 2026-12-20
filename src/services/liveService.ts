import type { User } from 'firebase/auth';

export interface LiveStreamRecord {
  stream_uid: string;
  title: string;
  category: string;
  viewers_count: number | string;
  likes_count: number | string;
  started_at: string;
  username: string;
  display_name: string;
  photo_url: string | null;
  host_uid: string;
  cover_url?: string | null;
}

export interface LiveStreamAccess {
  streamUid: string;
  roomName: string;
  serverUrl: string;
  token: string;
  role: 'host' | 'guest' | 'viewer';
}

export interface LiveCommentRecord {
  id: string | number;
  text: string;
  created_at: string;
  username: string;
  display_name: string;
  photo_url: string | null;
}

const apiBaseUrl = (): string => {
  const value = import.meta.env.VITE_TOKFXE_API_URL?.trim();
  return value ? value.replace(/\/+$/, '') : '';
};

async function authenticatedRequest<T>(
  user: User,
  path: string,
  method: 'GET' | 'POST' = 'GET',
  body?: unknown,
): Promise<T> {
  const baseUrl = apiBaseUrl();
  if (!baseUrl) {
    throw new Error(
      'خادم البث غير مضبوط لهذا النشر. أضف VITE_TOKFXE_API_URL في إعدادات Vercel ليشير إلى عنوان واجهة Tokfxe الخلفية، ثم أعد النشر.',
    );
  }

  const idToken = await user.getIdToken();
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${idToken}`,
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  const payload = await response.json().catch(() => null) as
    | { error?: string | { message?: string; code?: string } }
    | T
    | null;

  if (!response.ok) {
    const errorValue = (payload as { error?: string | { message?: string } } | null)?.error;
    const message = typeof errorValue === 'string'
      ? errorValue
      : errorValue?.message;
    if (response.status === 404 && !message) {
      throw new Error(
        'مسار خادم البث غير موجود (404). تحقق من VITE_TOKFXE_API_URL وأن خدمة Tokfxe الخلفية منشورة وتحتوي مسارات /api/live.',
      );
    }
    throw new Error(message || `تعذر الاتصال بخادم البث (HTTP ${response.status}).`);
  }

  if (payload === null) throw new Error('استجابة خادم البث غير صالحة.');
  return payload as T;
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
  input: { title: string; category: string; isPrivate: boolean; coverUrl?: string; allowComments?: boolean },
): Promise<LiveStreamAccess> {
  await syncLiveAccount(user);
  return authenticatedRequest<LiveStreamAccess>(user, '/api/live/streams', 'POST', input);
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
): Promise<void> {
  await authenticatedRequest<{ comment: { id: string | number } }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/comments`,
    'POST',
    { text },
  );
}


export interface LivePollRecord {
  pollUid: string;
  question: string;
  status: 'active' | 'closed';
  endsAt: string | null;
  createdAt: string;
  totalVotes: number;
  myVoteOptionId: string | null;
  options: Array<{ id: string; label: string; votes: number }>;
}

export async function fetchLiveRoomState(
  user: User,
  streamUid: string,
): Promise<{ activePoll: LivePollRecord | null }> {
  return authenticatedRequest<{ activePoll: LivePollRecord | null }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/state`,
  );
}

export async function createLivePoll(
  user: User,
  streamUid: string,
  input: { question: string; options: string[]; durationSeconds?: number },
): Promise<LivePollRecord> {
  const result = await authenticatedRequest<{ poll: LivePollRecord }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/polls`,
    'POST',
    { ...input, durationSeconds: input.durationSeconds ?? 300 },
  );
  return result.poll;
}

export async function voteInLivePoll(
  user: User,
  streamUid: string,
  pollUid: string,
  optionId: string,
): Promise<LivePollRecord> {
  const result = await authenticatedRequest<{ poll: LivePollRecord }>(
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
): Promise<LivePollRecord> {
  const result = await authenticatedRequest<{ poll: LivePollRecord }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/polls/${encodeURIComponent(pollUid)}/close`,
    'POST',
    {},
  );
  return result.poll;
}


export async function activateLiveGuestPublishing(
  user: User,
  streamUid: string,
): Promise<void> {
  await authenticatedRequest<{ canPublish: boolean }>(
    user,
    `/api/live/streams/${encodeURIComponent(streamUid)}/guests/publish`,
    'POST',
    {},
  );
}
