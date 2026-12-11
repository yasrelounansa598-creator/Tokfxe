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
 * WebRTC ICE configuration. Production TURN credentials must be supplied by
 * the authenticated server; shared public TURN credentials are intentionally removed.
 */
export const RTC_CONFIG: RTCConfiguration = {
  // STUN assists direct peer-to-peer connections. Production TURN credentials
  // must be issued by the Tokfxe server and must never be hard-coded in this app.
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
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
 * Requests real camera/microphone tracks. Never substitutes generated media:
 * a synthetic stream can make a failed call look connected when no real media
 * is being sent.
 */
export async function acquireUserMedia(
  callType: 'voice' | 'video'
): Promise<{ stream: MediaStream }> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('MEDIA_DEVICES_UNAVAILABLE');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    video: callType === 'video'
      ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }
      : false,
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  });

  if (!stream.getAudioTracks().length || (callType === 'video' && !stream.getVideoTracks().length)) {
    stream.getTracks().forEach((track) => track.stop());
    throw new Error('REQUIRED_MEDIA_TRACK_MISSING');
  }

  return { stream };
}

/**
 * Initiates an outgoing WebRTC call record in Firestore.
 */
export async function initiateFirestoreCall(
  callData: Omit<FirestoreCallDoc, 'status' | 'createdAt'>
): Promise<string> {
  if (!db) throw new Error('FIRESTORE_UNAVAILABLE');

  try {
    const callDocRef = doc(db, 'calls', callData.callId);
    const payload: FirestoreCallDoc = {
      ...callData,
      status: 'ringing',
      createdAt: new Date().toISOString(),
    };

    await setDoc(callDocRef, payload);
  } catch (err) {
    console.error('[Tok Fxe Call] Firestore call initiation failed:', err);
    throw err;
  }
  return callData.callId;
}

/**
 * Answers an incoming call by updating the Firestore record with the SDP answer.
 */
export async function answerFirestoreCall(
  callId: string,
  answer: RTCSessionDescriptionInit
): Promise<void> {
  if (!db) throw new Error('FIRESTORE_UNAVAILABLE');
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
    console.error('[Tok Fxe Call] Firestore call answer failed:', err);
    throw err;
  }
}

/**
 * Terminates or rejects an active call session.
 */
export async function endFirestoreCall(callId: string, status: 'rejected' | 'ended' = 'ended'): Promise<void> {
  if (!db) throw new Error('FIRESTORE_UNAVAILABLE');
  try {
    const callDocRef = doc(db, 'calls', callId);
    await updateDoc(callDocRef, {
      status,
      endedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[Tok Fxe Call] Failed to end call in Firestore:', err);
    throw err;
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
  if (!db) throw new Error('FIRESTORE_UNAVAILABLE');
  try {
    const colName = role === 'caller' ? 'callerCandidates' : 'receiverCandidates';
    const subCol = collection(db, 'calls', callId, colName);
    await addDoc(subCol, candidate.toJSON());
  } catch (err) {
    console.error('[Tok Fxe Call] Failed to send ICE candidate:', err);
    throw err;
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
  if (!db) throw new Error('FIRESTORE_UNAVAILABLE');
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
  if (!db) throw new Error('FIRESTORE_UNAVAILABLE');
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
