import type { PeerConnectionOptions, SignalEnvelope, SignalTransport } from "./types";

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
];

export class P2PPeer {
  private readonly pc: RTCPeerConnection;
  private readonly unsubscribe: () => void;
  private readonly pendingCandidates: RTCIceCandidateInit[] = [];
  private remoteDescriptionReady = false;
  private closed = false;

  constructor(
    private readonly localId: string,
    private readonly remoteId: string,
    private readonly conversationId: string,
    private readonly signaling: SignalTransport,
    private readonly options: PeerConnectionOptions = {},
  ) {
    this.pc = new RTCPeerConnection({
      iceServers: options.iceServers ?? DEFAULT_ICE_SERVERS,
    });
    this.pc.ontrack = (event) => {
      const stream = event.streams[0];
      if (stream) options.onRemoteStream?.(stream);
    };
    this.pc.ondatachannel = (event) => options.onDataChannel?.(event.channel);
    this.pc.onconnectionstatechange = () => options.onStateChange?.(this.pc.connectionState);
    this.pc.onicecandidate = (event) => {
      if (event.candidate) {
        void this.send({ type: "ice", candidate: event.candidate.toJSON() })
          .catch((error) => options.onError?.(error));
      }
    };
    this.unsubscribe = signaling.subscribe((message) => {
      if (message.from !== remoteId || message.to !== localId ||
          message.conversationId !== conversationId) return;
      void this.handleSignal(message).catch((error) => options.onError?.(error));
    });
  }

  async addLocalStream(stream: MediaStream): Promise<void> {
    if (this.closed) throw new Error("Peer connection is already closed.");
    for (const track of stream.getTracks()) this.pc.addTrack(track, stream);
  }

  createDataChannel(label = "fextok"): RTCDataChannel {
    if (this.closed) throw new Error("Peer connection is already closed.");
    return this.pc.createDataChannel(label, { ordered: true });
  }

  async startCall(): Promise<void> {
    if (this.closed) throw new Error("Peer connection is already closed.");
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    await this.send({ type: "offer", sdp: offer });
  }

  private async handleSignal(message: SignalEnvelope): Promise<void> {
    if (this.closed) return;
    const payload = message.payload;
    if (payload.type === "hangup") {
      this.options.onHangup?.();
      this.close();
      return;
    }
    if (payload.type === "offer") {
      await this.pc.setRemoteDescription(payload.sdp);
      this.remoteDescriptionReady = true;
      await this.flushCandidates();
      const answer = await this.pc.createAnswer();
      await this.pc.setLocalDescription(answer);
      await this.send({ type: "answer", sdp: answer });
    } else if (payload.type === "answer") {
      await this.pc.setRemoteDescription(payload.sdp);
      this.remoteDescriptionReady = true;
      await this.flushCandidates();
    } else if (this.remoteDescriptionReady) {
      await this.pc.addIceCandidate(payload.candidate);
    } else {
      this.pendingCandidates.push(payload.candidate);
    }
  }

  private async flushCandidates(): Promise<void> {
    for (const candidate of this.pendingCandidates.splice(0)) {
      await this.pc.addIceCandidate(candidate);
    }
  }

  private send(payload: SignalEnvelope["payload"]): Promise<void> {
    return this.signaling.send({
      version: 1,
      from: this.localId,
      to: this.remoteId,
      conversationId: this.conversationId,
      sentAt: Date.now(),
      payload,
    });
  }

  async hangup(): Promise<void> {
    if (this.closed) return;
    await this.send({ type: "hangup" }).catch((error) => this.options.onError?.(error));
    this.close();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.unsubscribe();
    this.pc.ontrack = null;
    this.pc.ondatachannel = null;
    this.pc.onicecandidate = null;
    this.pc.close();
  }

  get connectionState(): RTCPeerConnectionState {
    return this.pc.connectionState;
  }
}
