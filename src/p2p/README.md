# FexTok P2P foundation

This branch adds a local-first foundation and wires the existing voice/video call controller to a WebRTC peer connection. Firebase remains the account and rendezvous layer; media tracks are intended to travel peer-to-peer.

## Added modules

- `core/localDb.ts`: versioned IndexedDB stores for identity, media, and records.
- `core/identity.ts`: device-local P-256 signing identity; private key is non-extractable. This is not a Nostr key.
- `core/mediaVault.ts`: local Blob storage and quota usage inspection.
- `core/peer.ts`: WebRTC offer/answer, ICE candidate queueing, media tracks, data-channel lifecycle, and error/hangup callbacks.
- `transports/firestoreSignalTransport.ts`: authenticated Firestore mailbox for SDP/ICE metadata only.
- `services/callService.ts` and `context/AppContext.tsx`: call invitation/status plus P2P media negotiation; fake local loopback is removed.

## Deployment requirements

1. The app must run in a secure context (HTTPS or localhost) for Web Crypto, camera/microphone, and WebRTC.
2. Deploy the updated root `firestore.rules` before using the call-scoped `/calls/{callId}/signals` mailbox. Rules restrict invitations and signaling to the two authenticated call participants; the adapter expects Firebase Auth UIDs as peer IDs.
3. Firestore is used only as a rendezvous/signaling mailbox. It does not carry audio/video media, but reads/writes are subject to Firebase Spark quotas and limits.
4. The peer wrapper defaults to a public STUN server. STUN alone cannot guarantee connectivity across restrictive NATs/firewalls. Some networks require TURN; no TURN credentials are bundled.
5. Test two signed-in devices on separate networks. Permission prompts, browser autoplay rules, background suspension, and carrier NAT behavior can affect calls.

## Local storage and PWA

- IndexedDB is device-local and browser-managed, not a cloud backup. Account recovery and multi-device identity linking are not implemented.
- The service worker caches the app shell and same-origin versioned build assets only. It intentionally does not cache Firestore, authentication, private messages, or external media.
- The existing media upload path is not migrated to P2P. Do not remove Cloudinary or existing data until a separate media migration and retention plan is tested.

## Remaining production work

- Add an owned TURN option or a clearly surfaced fallback when direct connectivity fails.
- Add call timeout, busy state, cancellation, missed-call synchronization, reconnect handling, and robust permission/device switching.
- Test signaling rules in the Firebase Emulator and on real devices.
- Migrate messaging, feed, follows, live streaming, and media distribution separately; none of these are made P2P by this call integration.
- Add local-data export/recovery and browser storage quota management.
- Build and validate the Android TWA only after the hosted PWA domain and Digital Asset Links are configured.

This is an integration milestone, not a production-readiness claim. Do not merge/deploy until Firebase rules and two-device call tests are complete.
