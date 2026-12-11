import { collection, doc, getDoc, onSnapshot, orderBy, query, where, limit, runTransaction } from 'firebase/firestore';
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
  const originalRef = doc(db, 'posts', input.originalPostId);
  const createdAt = new Date().toISOString();

  return runTransaction(db, async (transaction) => {
    const [existing, original] = await Promise.all([
      transaction.get(ref),
      transaction.get(originalRef),
    ]);
    if (existing.exists()) return false;
    if (
      !original.exists() ||
      original.data().visibility !== 'public' ||
      original.data().userId !== input.originalAuthorId
    ) {
      throw new Error('المنشور الأصلي غير متاح لإعادة النشر.');
    }

    transaction.set(ref, {
      userId: input.userId,
      displayName: input.displayName.slice(0, 80),
      username: input.username.slice(0, 30),
      avatar: input.avatar.slice(0, 2048),
      originalPostId: input.originalPostId,
      originalAuthorId: input.originalAuthorId,
      caption: input.caption.slice(0, 2200),
      createdAt,
      visibility: 'public',
    });
    return true;
  });
}

export interface RepostFeedEntry {
  repostId: string;
  userId: string;
  displayName: string;
  username: string;
  avatar: string;
  originalPostId: string;
  originalAuthorId: string;
  createdAt: string;
  originalPost: import('./postService').FirestorePost;
}

/**
 * Resolves public repost records to their original public posts.
 * Reposts never copy ownership or media; the feed continues to reference
 * the original post document and drops stale/deleted/private originals.
 */
export function subscribeToPublicReposts(
  callback: (entries: RepostFeedEntry[]) => void
): () => void {
  if (!db) {
    callback([]);
    return () => {};
  }

  let active = true;
  let revision = 0;
  const repostsQuery = query(
    collection(db, 'reposts'),
    where('visibility', '==', 'public'),
    orderBy('createdAt', 'desc'),
    limit(50)
  );

  const unsubscribe = onSnapshot(
    repostsQuery,
    async (snapshot) => {
      const currentRevision = ++revision;
      try {
        const resolved = await Promise.all(snapshot.docs.map(async (repostDoc) => {
          const repost = repostDoc.data();
          if (
            typeof repost.originalPostId !== 'string' ||
            typeof repost.originalAuthorId !== 'string' ||
            typeof repost.userId !== 'string'
          ) return null;

          const originalSnapshot = await getDoc(doc(db!, 'posts', repost.originalPostId));
          if (!originalSnapshot.exists()) return null;
          const originalPost = originalSnapshot.data() as import('./postService').FirestorePost;
          if (
            originalPost.visibility !== 'public' ||
            originalPost.userId !== repost.originalAuthorId
          ) return null;

          return {
            repostId: repostDoc.id,
            userId: repost.userId,
            displayName: String(repost.displayName || 'مستخدم Tokfxe').slice(0, 80),
            username: String(repost.username || '').slice(0, 30),
            avatar: String(repost.avatar || ''),
            originalPostId: repost.originalPostId,
            originalAuthorId: repost.originalAuthorId,
            createdAt: String(repost.createdAt || ''),
            originalPost,
          } satisfies RepostFeedEntry;
        }));

        if (active && currentRevision === revision) {
          callback(resolved.filter((entry): entry is RepostFeedEntry => entry !== null));
        }
      } catch (error) {
        console.warn('[Tok Fxe] Reposts subscription resolution failed:', error);
        if (active && currentRevision === revision) callback([]);
      }
    },
    (error) => {
      console.warn('[Tok Fxe] Public reposts subscription failed:', error);
      if (active) callback([]);
    }
  );

  return () => {
    active = false;
    revision += 1;
    unsubscribe();
  };
}
