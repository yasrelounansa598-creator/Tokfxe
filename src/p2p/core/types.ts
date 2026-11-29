export type PeerId = string;

export interface LocalIdentity {
  id: PeerId;
  publicKey: JsonWebKey;
  privateKey: CryptoKey;
  createdAt: number;
}

export type SignalPayload =
  | { type: "offer"; sdp: RTCSessionDescriptionInit }
  | { type: "answer"; sdp: RTCSessionDescriptionInit }
  | { type: "ice"; candidate: RTCIceCandidateInit }
  | { type: "hangup" };

export interface SignalEnvelope {
  version: 1;
  from: PeerId;
  to: PeerId;
  conversationId: string;
  sentAt: number;
  payload: SignalPayload;
}

export interface SignalTransport {
  send(message: SignalEnvelope): Promise<void>;
  subscribe(handler: (message: SignalEnvelope) => void): () => void;
}

export interface PeerConnectionOptions {
  iceServers?: RTCIceServer[];
  onRemoteStream?: (stream: MediaStream) => void;
  onDataChannel?: (channel: RTCDataChannel) => void;
  onStateChange?: (state: RTCPeerConnectionState) => void;
  onError?: (error: unknown) => void;
  onHangup?: () => void;
}
