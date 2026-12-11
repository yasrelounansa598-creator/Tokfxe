import { doc, increment, runTransaction } from 'firebase/firestore';
import { db } from '../firebase/firestore';

/**
 * Counts one qualified view per authenticated viewer and public post.
 * A view is recorded only after the UI confirms sustained playback/visibility.
 * The deterministic viewer document prevents refresh/replay inflation.
 */
export async function recordQualifiedPostView(
  postId: string,
  viewerId: string,
): Promise<boolean> {
  if (!db || !postId.startsWith('post_') || !viewerId) return false;

  const postRef = doc(db, 'posts', postId);
  const viewRef = doc(db, 'posts', postId, 'views', viewerId);

  return runTransaction(db, async (transaction) => {
    const [postSnapshot, viewSnapshot] = await Promise.all([
      transaction.get(postRef),
      transaction.get(viewRef),
    ]);

    if (!postSnapshot.exists() || viewSnapshot.exists()) return false;
    const post = postSnapshot.data();
    if (
      post.visibility !== 'public' ||
      post.userId === viewerId ||
      post.author?.uid === viewerId
    ) return false;

    transaction.set(viewRef, {
      userId: viewerId,
      postId,
      createdAt: new Date().toISOString(),
    });
    transaction.update(postRef, {
      viewsCount: increment(1),
    });
    return true;
  });
}
