import {
  doc,
  getDoc,
  collection,
  query,
  where,
  getDocs,
  onSnapshot,
} from 'firebase/firestore';
import { auth } from '../firebase/config';
import { db, handleFirestoreError, OperationType } from '../firebase/firestore';

export type FollowStatus = 'none' | 'following' | 'requested';

export interface FollowRelationship {
  id: string;
  followerId: string;
  followingId: string;
  status: 'active' | 'pending';
  createdAt: string;
}

type FollowAction = 'follow' | 'unfollow' | 'accept' | 'reject' | 'removeFollower';

const apiBaseUrl = (): string => {
  const value = import.meta.env.VITE_TOKFXE_API_URL?.trim();
  return value ? value.replace(/\/+$/, '') : '';
};

async function performFollowAction(
  action: FollowAction,
  targetId: string
): Promise<{ status?: FollowStatus; message?: string }> {
  const user = auth?.currentUser;
  if (!user) throw new Error('يجب تسجيل الدخول لتنفيذ هذه العملية.');
  const idToken = await user.getIdToken();
  const response = await fetch(`${apiBaseUrl()}/api/follows`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(
      action === 'follow' || action === 'unfollow'
        ? { action, targetUserId: targetId }
        : { action, followerId: targetId }
    ),
  });

  const payload = await response.json().catch(() => ({})) as {
    error?: { message?: string };
    status?: FollowStatus;
    message?: string;
  };

  if (!response.ok) {
    throw new Error(payload.error?.message || 'تعذر تنفيذ عملية المتابعة.');
  }
  return payload;
}

/**
 * Live list of accounts followed by the signed-in user.
 */
export function subscribeToFollowingIds(
  currentUserId: string,
  callback: (followingIds: string[]) => void
): () => void {
  if (!db || !currentUserId) {
    callback([]);
    return () => {};
  }

  const followingQuery = query(
    collection(db, 'follows'),
    where('followerId', '==', currentUserId)
  );

  return onSnapshot(
    followingQuery,
    (snapshot) => callback(
      snapshot.docs
        .filter((item) => item.data().status === 'active')
        .map((item) => String(item.data().followingId || ''))
        .filter(Boolean)
    ),
    (error) => {
      console.warn('[Tok Fxe] Following list subscription failed:', error);
      callback([]);
    }
  );
}

export async function getFollowStatus(
  currentUserId: string,
  targetUserId: string
): Promise<FollowStatus> {
  if (!db || !currentUserId || !targetUserId || currentUserId === targetUserId) {
    return 'none';
  }

  const relId = `${currentUserId}_${targetUserId}`;
  try {
    const snap = await getDoc(doc(db, 'follows', relId));
    if (!snap.exists()) return 'none';
    return snap.data()?.status === 'active' ? 'following' : 'requested';
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `follows/${relId}`);
  }
}

export async function followUser(
  followerId: string,
  targetUserId: string
): Promise<{ status: FollowStatus; message: string }> {
  if (!targetUserId || followerId !== auth?.currentUser?.uid) {
    return { status: 'none', message: 'تعذر التحقق من هوية صاحب الطلب.' };
  }
  try {
    const result = await performFollowAction('follow', targetUserId);
    return {
      status: result.status ?? 'none',
      message: result.message ?? 'تم تنفيذ العملية.',
    };
  } catch (error) {
    return { status: 'none', message: error instanceof Error ? error.message : 'تعذر تنفيذ المتابعة.' };
  }
}

export async function unfollowUser(
  followerId: string,
  targetUserId: string
): Promise<{ status: FollowStatus; message: string }> {
  if (!targetUserId || followerId !== auth?.currentUser?.uid) {
    return { status: 'none', message: 'تعذر التحقق من هوية صاحب الطلب.' };
  }
  try {
    const result = await performFollowAction('unfollow', targetUserId);
    return { status: 'none', message: result.message ?? 'تم إلغاء المتابعة بنجاح.' };
  } catch (error) {
    return { status: 'none', message: error instanceof Error ? error.message : 'تعذر إلغاء المتابعة.' };
  }
}

export async function acceptFollowRequest(
  followerId: string,
  currentUserId: string
): Promise<void> {
  if (!followerId || currentUserId !== auth?.currentUser?.uid) {
    throw new Error('تعذر التحقق من هوية صاحب الطلب.');
  }
  await performFollowAction('accept', followerId);
}

export async function rejectFollowRequest(
  followerId: string,
  currentUserId: string
): Promise<void> {
  if (!followerId || currentUserId !== auth?.currentUser?.uid) {
    throw new Error('تعذر التحقق من هوية صاحب الطلب.');
  }
  await performFollowAction('reject', followerId);
}

export async function removeFollower(
  currentUserId: string,
  followerId: string
): Promise<void> {
  if (!followerId || currentUserId !== auth?.currentUser?.uid) {
    throw new Error('تعذر التحقق من هوية صاحب الطلب.');
  }
  await performFollowAction('removeFollower', followerId);
}

/**
 * Streams pending follow requests addressed to the signed-in account.
 * Firestore rules allow participants to read their own relationship records;
 * relationship mutations remain exclusively on the authenticated backend.
 */
export function subscribeToPendingFollowRequests(
  currentUserId: string,
  callback: (relationships: FollowRelationship[]) => void,
  onError?: (error: Error) => void,
): () => void {
  if (!db || !currentUserId || currentUserId !== auth?.currentUser?.uid) {
    callback([]);
    return () => undefined;
  }

  const pendingQuery = query(
    collection(db, 'follows'),
    where('followingId', '==', currentUserId),
    where('status', '==', 'pending'),
  );

  return onSnapshot(
    pendingQuery,
    (snapshot) => callback(snapshot.docs.map((document) => ({
      ...document.data(),
      id: document.id,
    }) as FollowRelationship)),
    (error) => {
      console.warn('[Tok Fxe] Pending follow request subscription failed:', error);
      onError?.(error);
      callback([]);
    },
  );
}

export async function getPendingFollowRequests(
  currentUserId: string
): Promise<FollowRelationship[]> {
  if (!db || !currentUserId) return [];
  try {
    const q = query(
      collection(db, 'follows'),
      where('followingId', '==', currentUserId),
      where('status', '==', 'pending')
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FollowRelationship);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'follows');
  }
}
