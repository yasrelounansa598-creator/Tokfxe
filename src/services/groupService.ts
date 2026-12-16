import {
  collection, collectionGroup, doc, onSnapshot, orderBy, query, where, limit,
  writeBatch, addDoc, runTransaction,
} from 'firebase/firestore';
import { db } from '../firebase/firestore';

export interface CommunityGroup {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  createdAt: string;
  visibility: 'public';
}

export interface CommunityPost {
  id: string;
  userId: string;
  displayName: string;
  username: string;
  avatar: string;
  text: string;
  createdAt: string;
}

export interface CommunityPostComment {
  id: string;
  userId: string;
  displayName: string;
  username: string;
  text: string;
  createdAt: string;
}

export function subscribeToPublicGroups(callback: (groups: CommunityGroup[]) => void): () => void {
  if (!db) { callback([]); return () => {}; }
  const q = query(collection(db, 'groups'), where('visibility', '==', 'public'), orderBy('createdAt', 'desc'), limit(40));
  return onSnapshot(q, (snapshot) => callback(snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as CommunityGroup))),
    (error) => { console.warn('[Tok Fxe] Groups subscription failed:', error); callback([]); });
}

export async function createCommunityGroup(input: { ownerId: string; name: string; description: string }): Promise<void> {
  if (!db) throw new Error('خدمة المجتمعات غير متاحة.');
  const name = input.name.trim();
  const description = input.description.trim();
  if (name.length < 3 || name.length > 48) throw new Error('اسم المجموعة يجب أن يكون بين 3 و48 حرفاً.');
  if (description.length > 240) throw new Error('الوصف طويل جداً.');
  const createdAt = new Date().toISOString();
  const groupRef = doc(collection(db, 'groups'));
  const batch = writeBatch(db);
  batch.set(groupRef, { ownerId: input.ownerId, name, description, createdAt, visibility: 'public' });
  batch.set(doc(db, 'groups', groupRef.id, 'members', input.ownerId), {
    userId: input.ownerId, role: 'owner', joinedAt: createdAt,
  });
  await batch.commit();
}

/**
 * Keeps membership state synchronized across devices for the signed-in user.
 * The collection-group query is restricted by userId and matching Firestore rules.
 */
export function subscribeToUserCommunityMemberships(
  userId: string,
  callback: (groupIds: string[]) => void,
): () => void {
  if (!db || !userId) {
    callback([]);
    return () => {};
  }

  const membershipsQuery = query(
    collectionGroup(db, 'members'),
    where('userId', '==', userId),
    limit(300),
  );

  return onSnapshot(
    membershipsQuery,
    (snapshot) => {
      const ids = snapshot.docs
        .map((item) => item.ref.parent.parent?.id || '')
        .filter(Boolean);
      callback(Array.from(new Set(ids)));
    },
    (error) => {
      console.warn('[Tok Fxe] Community memberships subscription failed:', error);
      callback([]);
    },
  );
}

export async function joinCommunityGroup(groupId: string, userId: string): Promise<boolean> {
  if (!db) throw new Error('خدمة المجتمعات غير متاحة.');
  const memberRef = doc(db, 'groups', groupId, 'members', userId);
  return runTransaction(db, async (transaction) => {
    const existing = await transaction.get(memberRef);
    if (existing.exists()) return false;
    transaction.set(memberRef, {
      userId,
      role: 'member',
      joinedAt: new Date().toISOString(),
    });
    return true;
  });
}

export function subscribeToCommunityPosts(groupId: string, callback: (posts: CommunityPost[]) => void): () => void {
  if (!db) { callback([]); return () => {}; }
  const q = query(collection(db, 'groups', groupId, 'posts'), orderBy('createdAt', 'desc'), limit(50));
  return onSnapshot(q, (snapshot) => callback(snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as CommunityPost))),
    (error) => { console.warn('[Tok Fxe] Community posts subscription failed:', error); callback([]); });
}

export async function createCommunityPost(input: {
  groupId: string; userId: string; displayName: string; username: string; avatar: string; text: string;
}): Promise<void> {
  if (!db) throw new Error('خدمة المجتمعات غير متاحة.');
  const text = input.text.trim();
  if (!text || text.length > 2000) throw new Error('اكتب منشوراً لا يتجاوز 2000 حرف.');
  await addDoc(collection(db, 'groups', input.groupId, 'posts'), {
    userId: input.userId, displayName: input.displayName.slice(0, 80),
    username: input.username.slice(0, 30), avatar: input.avatar.slice(0, 2048),
    text, createdAt: new Date().toISOString(),
  });
}

export function subscribeToCommunityPostComments(
  groupId: string, postId: string, callback: (comments: CommunityPostComment[]) => void,
): () => void {
  if (!db) { callback([]); return () => {}; }
  const q = query(collection(db, 'groups', groupId, 'posts', postId, 'comments'), orderBy('createdAt', 'asc'), limit(100));
  return onSnapshot(q, (snapshot) => callback(snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as CommunityPostComment))),
    (error) => { console.warn('[Tok Fxe] Community comments subscription failed:', error); callback([]); });
}

export async function addCommunityPostComment(input: {
  groupId: string; postId: string; userId: string; displayName: string; username: string; text: string;
}): Promise<void> {
  if (!db) throw new Error('خدمة المجتمعات غير متاحة.');
  const text = input.text.trim();
  if (!text || text.length > 500) throw new Error('يجب أن يكون التعليق بين حرف واحد و500 حرف.');
  await addDoc(collection(db, 'groups', input.groupId, 'posts', input.postId, 'comments'), {
    userId: input.userId, displayName: input.displayName.slice(0, 80),
    username: input.username.slice(0, 30), text, createdAt: new Date().toISOString(),
  });
}


export interface CommunityMessage {
  id: string;
  userId: string;
  displayName: string;
  username: string;
  avatar: string;
  text: string;
  createdAt: string;
}

/** Subscribe to the newest public-group chat messages in chronological order. */
export function subscribeToCommunityMessages(
  groupId: string,
  callback: (messages: CommunityMessage[]) => void,
): () => void {
  if (!db || !groupId) { callback([]); return () => {}; }
  const q = query(
    collection(db, 'groups', groupId, 'messages'),
    orderBy('createdAt', 'desc'),
    limit(100),
  );
  return onSnapshot(
    q,
    (snapshot) => callback(
      snapshot.docs
        .map((item) => ({ id: item.id, ...item.data() } as CommunityMessage))
        .reverse(),
    ),
    (error) => {
      console.warn('[Tok Fxe] Community chat subscription failed:', error);
      callback([]);
    },
  );
}

export async function sendCommunityMessage(input: {
  groupId: string;
  userId: string;
  displayName: string;
  username: string;
  avatar: string;
  text: string;
}): Promise<void> {
  if (!db) throw new Error('خدمة المحادثات الجماعية غير متاحة.');
  const text = input.text.trim();
  if (!text || text.length > 1000) throw new Error('يجب أن تكون الرسالة بين حرف واحد و1000 حرف.');
  await addDoc(collection(db, 'groups', input.groupId, 'messages'), {
    userId: input.userId,
    displayName: input.displayName.slice(0, 80),
    username: input.username.slice(0, 30),
    avatar: input.avatar.slice(0, 2048),
    text,
    createdAt: new Date().toISOString(),
  });
}
