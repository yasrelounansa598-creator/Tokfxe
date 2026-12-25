import {
  addDoc,
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { db } from '../firebase/firestore';

export interface StoryItem {
  id: string;
  userId: string;
  displayName: string;
  username: string;
  avatar: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  caption: string;
  createdAt: string;
  expiresAt: string;
}

export async function createStory(input: Omit<StoryItem, 'id' | 'createdAt' | 'expiresAt'>): Promise<void> {
  if (!db) throw new Error('خدمة القصص غير متاحة حالياً.');
  let mediaUrl: URL | null = null;
  try { mediaUrl = new URL(input.mediaUrl); } catch { /* validated below */ }
  if (!input.userId || mediaUrl?.protocol !== 'https:' || mediaUrl.hostname !== 'res.cloudinary.com' || !/^\\/[A-Za-z0-9_-]+\\//.test(mediaUrl.pathname)) {
    throw new Error('بيانات القصة أو رابط الوسائط غير صالح.');
  }
  const now = Date.now();
  await addDoc(collection(db, 'stories'), {
    ...input,
    visibility: 'public',
    caption: input.caption.trim().slice(0, 180),
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
  });
}

export function subscribeToActiveStories(callback: (stories: StoryItem[]) => void): () => void {
  if (!db) {
    callback([]);
    return () => {};
  }
  const storiesQuery = query(collection(db, 'stories'), where('visibility', '==', 'public'), orderBy('createdAt', 'desc'), limit(80));
  return onSnapshot(storiesQuery, (snapshot) => {
    const now = Date.now();
    const stories = snapshot.docs
      .map((item) => ({ id: item.id, ...item.data() } as StoryItem))
      .filter((story) => Date.parse(story.expiresAt) > now)
      .sort((a, b) => a.userId.localeCompare(b.userId) || a.createdAt.localeCompare(b.createdAt));
    callback(stories);
  }, (error) => {
    console.warn('[Tok Fxe] Stories subscription failed:', error);
    callback([]);
  });
}
