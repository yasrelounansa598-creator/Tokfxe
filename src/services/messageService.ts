import {
  collection,
  getDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  where,
  writeBatch,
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
    where('participantIds', 'array-contains', userId),
    orderBy('updatedAt', 'desc')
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
  if (!cleanText && !mediaUrl.trim()) return '';
  if (cleanText.length > 2000) throw new Error('الرسالة أطول من الحد المسموح.');
  const conversationId = conversationIdFor(senderId, recipientId);
  const conversationRef = doc(db, 'conversations', conversationId);
  const messageRef = doc(collection(conversationRef, 'messages'));
  const now = new Date().toISOString();
  const participantIds = [senderId, recipientId].sort();

  try {
    const existingConversation = await getDoc(conversationRef);
    const batch = writeBatch(db);
    batch.set(messageRef, {
      senderId,
      text: cleanText,
      mediaType,
      mediaUrl,
      createdAt: now,
    });
    const metadata = {
      updatedAt: now,
      lastMessage: cleanText || (mediaType === 'image' ? '📷 صورة' : mediaType === 'video' ? '🎬 فيديو' : '🎙️ وسائط'),
      lastMessageAt: now,
      lastSenderId: senderId,
    };
    if (existingConversation.exists()) {
      batch.update(conversationRef, metadata);
    } else {
      batch.set(conversationRef, {
        participantIds,
        createdAt: now,
        ...metadata,
      });
    }
    await batch.commit();
    return conversationId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `conversations/${conversationId}`);
  }
}
