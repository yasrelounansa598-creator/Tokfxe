import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/firestore';
import type { NotificationItem } from '../types';

interface StoredGiftNotification {
  recipientId: string;
  actorId?: string;
  actorName?: string;
  actorUsername?: string;
  actorAvatar?: string;
  type?: 'gift';
  text?: string;
  time?: string;
  createdAt?: string;
  isRead?: boolean;
}

export function subscribeToGiftNotifications(
  userId: string,
  onChange: (items: NotificationItem[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  if (!db) {
    onError(new Error('قاعدة بيانات الإشعارات غير متاحة.'));
    return () => undefined;
  }

  const notificationsQuery = query(
    collection(db, 'notifications'),
    where('recipientId', '==', userId),
    limit(50),
  );

  return onSnapshot(notificationsQuery, (snapshot) => {
    const items = snapshot.docs.map((document) => {
      const data = document.data() as StoredGiftNotification;
      return {
        id: `gift-remote-${document.id}`,
        type: 'gift' as const,
        user: {
          name: data.actorName || 'مستخدم Tokfxe',
          username: data.actorUsername || '',
          avatar: data.actorAvatar || '',
        },
        text: data.text || 'أرسل لك هدية.',
        time: data.time || data.createdAt || '',
        isRead: data.isRead === true,
      };
    }).sort((a, b) => {
      const aTime = Date.parse(a.time);
      const bTime = Date.parse(b.time);
      return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
    });
    onChange(items);
  }, (error) => {
    onError(error);
  });
}


/** Persist the read state of a server-created gift notification. */
export async function markGiftNotificationAsRead(notificationId: string): Promise<void> {
  if (!db) throw new Error('قاعدة بيانات الإشعارات غير متاحة.');
  const documentId = notificationId.startsWith('gift-remote-')
    ? notificationId.slice('gift-remote-'.length)
    : notificationId;
  if (!documentId || documentId.length > 512) {
    throw new Error('معرّف الإشعار غير صالح.');
  }
  await updateDoc(doc(db, 'notifications', documentId), { isRead: true });
}
