import {
  collection,
  getDoc,
  doc,
  runTransaction,
  onSnapshot,
  orderBy,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase/firestore';

export interface FirestoreConversation {
  id: string;
  participantIds: string[];
  createdAt: string;
  updatedAt: string;
  lastMessage: string;
  lastMessageAt: string;
  lastSenderId: string;
}

export interface FirestoreDirectMessage {
  id: string;
  senderId: string;
  text: string;
  mediaType: 'text' | 'image' | 'video' | 'audio';
  mediaUrl: string;
  createdAt: string;
}

const conversationIdFor = (firstUid: string, secondUid: string): string =>
  [firstUid, secondUid].sort().join('_');

export function subscribeToUserConversations(
  userId: string,
  onChange: (items: FirestoreConversation[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  if (!db || !userId) {
    onError(new Error('المصادقة أو قاعدة البيانات غير متاحة.'));
    return () => undefined;
  }

  const q = query(
    collection(db, 'conversations'),
    where('participantIds', 'array-contains', userId)
  );

  return onSnapshot(q, (snapshot) => {
    const items = snapshot.docs.map((item) => ({
      id: item.id,
      ...item.data(),
    } as FirestoreConversation));
    items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    onChange(items);
  }, (error) => {
    onError(error);
  });
}

export function subscribeToConversationMessages(
  conversationId: string,
  onChange: (items: FirestoreDirectMessage[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  if (!db || !conversationId) {
    onError(new Error('المحادثة أو قاعدة البيانات غير متاحة.'));
    return () => undefined;
  }

  const q = query(
    collection(db, 'conversations', conversationId, 'messages'),
    orderBy('createdAt', 'asc')
  );

  return onSnapshot(q, (snapshot) => {
    onChange(snapshot.docs.map((item) => ({
      id: item.id,
      ...item.data(),
    } as FirestoreDirectMessage)));
  }, (error) => {
    onError(error);
  });
}

export async function ensureFirestoreConversation(
  currentUserId: string,
  partnerUserId: string
): Promise<string> {
  if (!db) throw new Error('قاعدة بيانات Firestore غير متصلة.');
  const firestore = db;
  if (!currentUserId || !partnerUserId || currentUserId === partnerUserId) {
    throw new Error('حساب المستلم غير صالح.');
  }

  const participantIds = [currentUserId, partnerUserId].sort();
  const conversationId = conversationIdFor(currentUserId, partnerUserId);
  const conversationRef = doc(firestore, 'conversations', conversationId);

  try {
    await runTransaction(firestore, async (transaction) => {
      const [conversationSnapshot, currentProfile, partnerProfile] = await Promise.all([
        transaction.get(conversationRef),
        transaction.get(doc(firestore, 'users', currentUserId)),
        transaction.get(doc(firestore, 'users', partnerUserId)),
      ]);
      if (!currentProfile.exists() || !partnerProfile.exists()) {
        throw new Error('لا يمكن بدء محادثة قبل اكتمال ملفَي المستخدمين.');
      }
      if (conversationSnapshot.exists()) {
        const existing = conversationSnapshot.data() as FirestoreConversation;
        if (
          !Array.isArray(existing.participantIds)
          || existing.participantIds.length !== 2
          || !participantIds.every((id) => existing.participantIds.includes(id))
        ) {
          throw new Error('معرّف المحادثة مرتبط بمشاركين غير متطابقين.');
        }
        return;
      }

      const now = new Date().toISOString();
      transaction.set(conversationRef, {
        participantIds,
        createdAt: now,
        updatedAt: now,
        lastMessage: '',
        lastMessageAt: now,
        lastSenderId: currentUserId,
      });
    });
    return conversationId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `conversations/${conversationId}`);
  }
}

export async function sendFirestoreDirectMessage(
  senderId: string,
  recipientId: string,
  text: string,
  mediaType: 'text' | 'image' | 'video' | 'audio' = 'text',
  mediaUrl = ''
): Promise<string> {
  if (!db) throw new Error('قاعدة بيانات Firestore غير متصلة.');
  if (!senderId || !recipientId || senderId === recipientId) {
    throw new Error('هوية المرسل أو المستلم غير صالحة.');
  }

  const cleanText = text.trim();
  const cleanMediaUrl = mediaUrl.trim();
  if (!cleanText && !cleanMediaUrl) return '';
  if (cleanText.length > 2000) throw new Error('الرسالة أطول من الحد المسموح.');

  if (mediaType === 'text') {
    if (cleanMediaUrl) throw new Error('رسالة النص لا يمكن أن تحتوي على رابط وسائط.');
  } else {
    if (!cleanMediaUrl || cleanMediaUrl.length > 2048) {
      throw new Error('رابط الوسائط غير صالح.');
    }
    try {
      const parsedMediaUrl = new URL(cleanMediaUrl);
      if (
        parsedMediaUrl.protocol !== 'https:'
        || parsedMediaUrl.hostname !== 'res.cloudinary.com'
        || !/^\\/[A-Za-z0-9_-]+\\//.test(parsedMediaUrl.pathname)
      ) {
        throw new Error('رابط الوسائط غير موثوق.');
      }
    } catch {
      throw new Error('يجب أن يكون رابط الوسائط رابط Cloudinary آمنًا وصالحًا.');
    }
  }

  const conversationId = conversationIdFor(senderId, recipientId);
  const conversationRef = doc(db, 'conversations', conversationId);
  const messageRef = doc(collection(conversationRef, 'messages'));
  const now = new Date().toISOString();
  const participantIds = [senderId, recipientId].sort();

  try {
    await runTransaction(db, async (transaction) => {
      const existingConversation = await transaction.get(conversationRef);
      const metadata = {
        updatedAt: now,
        lastMessage: cleanText || (mediaType === 'image' ? '📷 صورة' : mediaType === 'video' ? '🎬 فيديو' : '🎙️ وسائط'),
        lastMessageAt: now,
        lastSenderId: senderId,
      };

      if (existingConversation.exists()) {
        const existing = existingConversation.data() as FirestoreConversation;
        if (
          !Array.isArray(existing.participantIds)
          || existing.participantIds.length !== 2
          || !participantIds.every((id) => existing.participantIds.includes(id))
        ) {
          throw new Error('بيانات أطراف المحادثة غير متطابقة.');
        }
        transaction.update(conversationRef, metadata);
      } else {
        transaction.set(conversationRef, {
          participantIds,
          createdAt: now,
          ...metadata,
        });
      }

      transaction.set(messageRef, {
        senderId,
        text: cleanText,
        mediaType,
        mediaUrl: cleanMediaUrl,
        createdAt: now,
      });
    });
    return conversationId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `conversations/${conversationId}`);
  }
}
