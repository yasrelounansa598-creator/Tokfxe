import {
  addDoc,
  collection,
  deleteDoc,
  onSnapshot,
  query,
  where,
  type Firestore,
} from "firebase/firestore";
import type { SignalEnvelope, SignalPayload, SignalTransport } from "../core/types";

const SIGNAL_COLLECTION = "p2pSignals";
const MAX_SIGNAL_TEXT_LENGTH = 200_000;

function isSignalPayload(value: unknown): value is SignalPayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as Record<string, unknown>;
  if (payload.type === "hangup") return true;
  if (payload.type === "ice") {
    return !!payload.candidate && typeof payload.candidate === "object";
  }
  if (payload.type === "offer" || payload.type === "answer") {
    const sdp = (payload.sdp as Record<string, unknown> | undefined)?.sdp;
    return typeof sdp === "string" && sdp.length > 0 && sdp.length <= MAX_SIGNAL_TEXT_LENGTH;
  }
  return false;
}

function isSignalEnvelope(value: unknown): value is SignalEnvelope {
  if (!value || typeof value !== "object") return false;
  const message = value as Record<string, unknown>;
  return message.version === 1
    && typeof message.from === "string"
    && typeof message.to === "string"
    && typeof message.conversationId === "string"
    && typeof message.sentAt === "number"
    && isSignalPayload(message.payload);
}

/**
 * Firestore is used only as a transient signaling mailbox. Media tracks stay peer-to-peer.
 * The authenticated Firebase UID must be used for from/to and enforced by firestore.rules.
 */
export function createFirestoreSignalTransport(
  firestore: Firestore,
  localUserId: string,
  conversationId: string,
): SignalTransport {
  if (!localUserId.trim()) throw new Error("An authenticated user ID is required for P2P signaling.");
  if (!conversationId.trim()) throw new Error("A conversation ID is required for P2P signaling.");

  return {
    async send(message) {
      if (message.from !== localUserId) {
        throw new Error("P2P signaling sender does not match the authenticated user.");
      }
      if (!message.to || message.to === localUserId) {
        throw new Error("A different recipient is required for P2P signaling.");
      }
      if (message.conversationId !== conversationId || !isSignalEnvelope(message)) {
        throw new Error("Invalid P2P signaling message.");
      }
      await addDoc(collection(firestore, SIGNAL_COLLECTION), message);
    },

    subscribe(handler) {
      const inbox = query(
        collection(firestore, SIGNAL_COLLECTION),
        where("to", "==", localUserId),
        where("conversationId", "==", conversationId),
      );

      return onSnapshot(inbox, (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type !== "added") return;
          const data: unknown = change.doc.data();
          if (!isSignalEnvelope(data) || data.to !== localUserId) {
            void deleteDoc(change.doc.ref).catch((error) => {
              console.warn("[Tok Fxe P2P] Could not remove invalid signal:", error);
            });
            return;
          }

          handler(data);
          // A signal is a short-lived mailbox item, not a conversation history record.
          void deleteDoc(change.doc.ref).catch((error) => {
            console.warn("[Tok Fxe P2P] Could not acknowledge delivered signal:", error);
          });
        });
      }, (error) => {
        console.warn("[Tok Fxe P2P] Signaling subscription failed:", error);
      });
    },
  };
}
