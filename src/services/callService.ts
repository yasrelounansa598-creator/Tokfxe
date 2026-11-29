import {
  collection,
  doc,
  setDoc,
  updateDoc,
  onSnapshot,
  query,
  where,
  addDoc,
  Firestore,
} from 'firebase/firestore';
import { db } from '../firebase/firestore';

/**
 * WebRTC ICE Server Configuration:
 * Public Google STUN servers + OpenRelay TURN servers for NAT / symmetric firewall traversal.
 */
export const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
    {
      urls: [
        'stun:openrelay.metered.ca:80',
        'turn:openrelay.metered.ca:80',
        'turn:openrelay.metered.ca:443',
        'turns:openrelay.metered.ca:443?transport=tcp',
      ],
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ],
  iceCandidatePoolSize: 10,
};

export interface FirestoreCallDoc {
  callId: string;
  callerId: string;
  callerName: string;
  callerUsername: string;
  callerAvatar: string;
  receiverId: string;
  receiverName: string;
  receiverUsername: string;
  receiverAvatar: string;
  callType: 'voice' | 'video';
  status: 'ringing' | 'accepted' | 'rejected' | 'ended';
  offer?: { type: string; sdp: string };
  answer?: { type: string; sdp: string };
  createdAt: string;
  endedAt?: string;
}

/**
 * Requests real camera/microphone devices. Never substitutes generated media:
 * a synthetic stream can make a call appear connected while transmitting no user audio/video.
 */
export async function acquireUserMedia(
  callType: 'voice' | 'video',
  _customLabel = 'الكاميرا المحلية'
): Promise<{ stream: MediaStream; isSynthetic: false }> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('المكالمات تتطلب HTTPS ومتصفحاً يدعم الوصول إلى الكاميرا والميكروفون.');
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video:
        callType === 'video'
          ? {
              facingMode: 'user',
              width: { ideal: 640 },
              height: { ideal: 480 },
            }
          : false,
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    return { stream, isSynthetic: false };
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'unknown device error';
    throw new Error(`تعذر الوصول إلى الكاميرا أو الميكروفون: ${reason}`);
  }
}

/**
 * Initiates an outgoing WebRTC call record in Firestore.
 */
export async function initiateFirestoreCall(
  callData: Omit<FirestoreCallDoc, 'status' | 'createdAt'>
): Promise<string> {
  if (!db) throw new Error('Firestore is not configured; online calls are unavailable.');

  const callDocRef = doc(db, 'calls', callData.callId);
  const payload: FirestoreCallDoc = {
    ...callData,
    status: 'ringing',
    createdAt: new Date().toISOString(),
  };

  // Do not report a successful call if the invitation was not actually stored.
  await setDoc(callDocRef, payload);
  return callData.callId;
}

/**
 * Marks an incoming call as accepted. SDP/ICE exchange is handled by the P2P signaling mailbox.
 */
export async function acceptFirestoreCall(callId: string): Promise<void> {
  if (!db) throw new Error('Firestore is not configured; online calls are unavailable.');
  await updateDoc(doc(db, 'calls', callId), {
    status: 'accepted',
  });
}

/**
 * Answers an incoming call by updating the Firestore record with the SDP answer.
 */
export async function answerFirestoreCall(
  callId: string,
  answer: RTCSessionDescriptionInit
): Promise<void> {
  if (!db) return;
  try {
    const callDocRef = doc(db, 'calls', callId);
    await updateDoc(callDocRef, {
      status: 'accepted',
      answer: {
        type: answer.type,
        sdp: answer.sdp,
      },
    });
  } catch (err) {
    console.warn('[Tok Fxe Call] Firestore call answer notice:', err);
  }
}

/**
 * Terminates or rejects an active call session.
 */
export async function endFirestoreCall(callId: string, status: 'rejected' | 'ended' = 'ended'): Promise<void> {
  if (!db) return;
  try {
    const callDocRef = doc(db, 'calls', callId);
    await updateDoc(callDocRef, {
      status,
      endedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('[Tok Fxe Call] Failed to end call in Firestore:', err);
  }
}

/**
 * Sends an ICE candidate to the peer via Firestore subcollections.
 */
export async function sendFirestoreIceCandidate(
  callId: string,
  role: 'caller' | 'receiver',
  candidate: RTCIceCandidate
): Promise<void> {
  if (!db) return;
  try {
    const colName = role === 'caller' ? 'callerCandidates' : 'receiverCandidates';
    const subCol = collection(db, 'calls', callId, colName);
    await addDoc(subCol, candidate.toJSON());
  } catch (err) {
    console.warn('[Tok Fxe Call] Failed to send ICE candidate:', err);
  }
}

/**
 * Listens for incoming calls targeted to receiverUserId in real time.
 */
export function subscribeToIncomingCalls(
  firestore: Firestore,
  receiverUserId: string,
  onIncomingCall: (call: FirestoreCallDoc) => void
): () => void {
  const callsRef = collection(firestore, 'calls');
  const q = query(
    callsRef,
    where('receiverId', '==', receiverUserId),
    where('status', '==', 'ringing')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'added') {
          onIncomingCall(change.doc.data() as FirestoreCallDoc);
        }
      });
    },
    (error) => {
      console.warn('[Tok Fxe Call] Incoming calls listener notice:', error.message);
    }
  );
}

/**
 * Listens for updates to an active call document (answer, end, reject).
 */
export function subscribeToCallSession(
  callId: string,
  onUpdate: (call: FirestoreCallDoc) => void
): () => void {
  if (!db) return () => {};
  const callDocRef = doc(db, 'calls', callId);

  return onSnapshot(
    callDocRef,
    (snapshot) => {
      if (snapshot.exists()) {
        onUpdate(snapshot.data() as FirestoreCallDoc);
      }
    },
    (error) => {
      console.warn('[Tok Fxe Call] Call session update error:', error.message);
    }
  );
}

/**
 * Listens to remote ICE candidates generated by the peer.
 */
export function subscribeToRemoteIceCandidates(
  callId: string,
  peerRole: 'caller' | 'receiver',
  onCandidate: (candidate: RTCIceCandidateInit) => void
): () => void {
  if (!db) return () => {};
  const colName = peerRole === 'caller' ? 'callerCandidates' : 'receiverCandidates';
  const subCol = collection(db, 'calls', callId, colName);

  return onSnapshot(
    subCol,
    (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'added') {
          onCandidate(change.doc.data() as RTCIceCandidateInit);
        }
      });
    },
    (error) => {
      console.warn('[Tok Fxe Call] Remote ICE candidate listener error:', error.message);
    }
  );
}
