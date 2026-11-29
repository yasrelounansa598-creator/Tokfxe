# FexTok P2P foundation

This branch introduces a local-first foundation and an optional Firestore signaling mailbox. It does not yet replace the production Firebase/Cloudinary feed, account, or upload flows.

## Added modules

- `core/localDb.ts`: versioned IndexedDB stores for identity, media, and records.
- `core/identity.ts`: device-local P-256 signing identity; private key is non-extractable. This is not a Nostr key.
- `core/mediaVault.ts`: local Blob storage and quota usage inspection.
- `core/peer.ts`: WebRTC offer/answer, ICE candidate queueing, media tracks, and data-channel lifecycle.
- `core/types.ts`: typed signaling and peer contracts.
- `transports/firestoreSignalTransport.ts`: authenticated Firestore mailbox for SDP/ICE signaling messages. It stores signaling metadata only; audio/video tracks are not uploaded to Firestore.

## Signaling and network constraints

1. The app must run in a secure context (HTTPS or localhost) for Web Crypto, camera/microphone, and WebRTC.
2. The Firestore transport requires the signed-in Firebase UID as the local/remote peer IDs and the matching `p2pSignals` rules in the root `firestore.rules` file. Deploy those rules before using the adapter.
3. Firestore is a rendezvous/signaling service, not the media path. Actual media is sent over WebRTC when a direct route can be established.
4. The peer wrapper defaults to a public STUN server. STUN alone cannot guarantee connectivity across restrictive NATs/firewalls. A TURN relay is still needed for some networks; no TURN credentials are bundled.
5. Firestore signaling uses reads/writes and is subject to Spark quotas and billing limits. This is not a zero-server architecture.
6. IndexedDB is device-local and browser-managed. It is not a cloud backup; export/recovery controls are required before local-only data can be considered safe.
7. Peer identity keys in IndexedDB are local to this browser profile. Account recovery and multi-device identity linking are not implemented.
8. No Firebase or Cloudinary data is deleted or migrated by these modules.

## Integration status

The adapter and peer wrapper are not yet wired into the existing call UI. Existing calls still use the legacy Firestore call document flow. Feed, messaging, moderation, and live streaming also remain on their current implementations. Do not describe the app as production-ready until the new call path, migrations, security rules, quota handling, and browser/device tests are complete.
