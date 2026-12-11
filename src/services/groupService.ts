import {
  addDoc, collection, doc, getDoc, onSnapshot, orderBy, query, setDoc, where, limit,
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
  const group = await addDoc(collection(db, 'groups'), {
    ownerId: input.ownerId, name, description, createdAt, visibility: 'public',
  });
  await setDoc(doc(db, 'groups', group.id, 'members', input.ownerId), {
    userId: input.ownerId, role: 'owner', joinedAt: createdAt,
  });
}

export async function joinCommunityGroup(groupId: string, userId: string): Promise<boolean> {
  if (!db) throw new Error('خدمة المجتمعات غير متاحة.');
  const memberRef = doc(db, 'groups', groupId, 'members', userId);
  const existing = await getDoc(memberRef);
  if (existing.exists()) return false;
  await setDoc(memberRef, { userId, role: 'member', joinedAt: new Date().toISOString() });
  return true;
}
