import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase/firestore';

export async function createRepost(input: {
  userId: string;
  displayName: string;
  username: string;
  avatar: string;
  originalPostId: string;
  originalAuthorId: string;
  caption: string;
}): Promise<boolean> {
  if (!db) throw new Error('خدمة إعادة النشر غير متاحة.');
  if (!input.originalPostId.startsWith('post_')) throw new Error('هذا المحتوى التجريبي غير منشور على الخادم بعد.');
  if (input.userId === input.originalAuthorId) throw new Error('لا يمكنك إعادة نشر محتواك بهذه الطريقة.');
  const id = input.userId + '_' + input.originalPostId;
  const ref = doc(db, 'reposts', id);
  const existing = await getDoc(ref);
  if (existing.exists()) return false;
  await setDoc(ref, {
    userId: input.userId,
    displayName: input.displayName.slice(0, 80),
    username: input.username.slice(0, 30),
    avatar: input.avatar,
    originalPostId: input.originalPostId,
    originalAuthorId: input.originalAuthorId,
    caption: input.caption.slice(0, 2200),
    createdAt: new Date().toISOString(),
    visibility: 'public',
  });
  return true;
}
