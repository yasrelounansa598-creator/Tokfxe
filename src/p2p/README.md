# FexTok P2P foundation

This branch introduces a provider-neutral, local-first foundation. It does not yet replace the production Firebase/Cloudinary flows.

## Added modules

- `core/localDb.ts`: versioned IndexedDB stores for identity, media, and records.
- `core/identity.ts`: device-local P-256 signing identity; private key is non-extractable.
- `core/mediaVault.ts`: local Blob storage and quota usage inspection.
- `core/peer.ts`: WebRTC offer/answer, ICE candidate queueing, media tracks, and data-channel lifecycle.
- `core/types.ts`: typed signaling and peer contracts.

## Important deployment constraints

1. The application must run in a secure context (HTTPS or localhost) for Web Crypto, camera/microphone, and WebRTC features.
2. WebRTC still needs a signaling transport to exchange SDP and ICE candidates. This branch defines the interface but intentionally does not choose a hosted relay or silently depend on Firestore.
3. Direct P2P is not guaranteed on every NAT/firewall. Production-grade reliability normally requires TURN fallback; a public STUN endpoint alone is not sufficient.
4. IndexedDB is device-local and browser-managed. It is not a durable cloud backup; users need export/backup controls before local data can be considered safe.
5. Peer identity keys in IndexedDB are local to this browser profile. Account recovery and multi-device identity linking are not implemented here.
6. No Firebase or Cloudinary data is deleted or migrated by these modules.

## Integration status

These modules are an isolated foundation and are not yet wired into the existing feed, auth, calling, or upload screens. Do not describe the app as production-ready until the adapter layer, migrations, UI integration, security review, and browser/device tests are complete.
