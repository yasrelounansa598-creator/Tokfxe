# Tok Fxe Completion Tracker

Last reviewed: 2026-12-23

This tracker separates repository/CI work that can be verified without touching the owner's local server from work that requires real-device or local-infrastructure validation. A successful build is not proof of end-to-end product completion.

## Verified repository and CI status

- `main` is the canonical branch.
- The latest verified main commit is `256f567d2f477b329225e0aefc27da3e46b519a2` (PR #46).
- The Web Build workflow passed: frontend and backend type checks, backend unit tests, clean PostgreSQL migration run, repeat migration/idempotency run, production web build, and frontend/backend Docker image smoke tests.
- The Android workflow passed and produced a debug APK from the Capacitor web wrapper. This is not a signed release build.
- The Firestore emulator regression workflow passed.
- CodeQL Java/Kotlin and JavaScript/TypeScript workflow passed. This does not by itself prove that the repository has no open code-scanning alerts.
- The GitHub Container Registry workflow passed for the verified main commit and published the web and API images to GHCR. Publishing images does not update the owner's local server.
- The frontend build receives Firebase web configuration from GitHub Actions variables. Never print or commit Firebase configuration values or service-account credentials.
- PostgreSQL migrations are intentionally run as an explicit operation; the API server does not automatically migrate a production database on startup.

## Live streaming and replay

### Implemented in the repository

- The React application integrates with the LiveKit client SDK to create/join rooms, publish host media, subscribe to room media, and manage room events.
- The backend issues role-aware LiveKit participant tokens and exposes stream lifecycle routes.
- Live stream comments, guest permissions, moderation and gift-related operations have backend routes and application integration.
- The stream termination route marks the stream ended and attempts to delete the LiveKit room.

### Not yet verified / remaining

- Cloud/server-side recording and replay storage are not implemented end-to-end. The current end-stream flow reports that a replay was not saved when cloud recording is unavailable.
- The backend currently does not start/stop an Egress recording job or expose a secured replay playback lifecycle.
- Do not add or enable a local Egress/Redis deployment as part of this repository-only work. It depends on the owner's local LiveKit topology and machine resources, which are deliberately out of scope until separately authorized.
- Real multi-device tests are still needed for host/viewer publishing and playback, camera/microphone permissions, reconnects, token expiry, guest publishing, host disconnect, and cleanup.
- Do not claim replay support until recording, durable file storage, access control, playback, retention/deletion, and failure recovery are all implemented and tested.

## Remaining work that does not require the owner's local server

- Review and improve automated backend tests for authorization, stream lifecycle edge cases, wallet ledger idempotency, manual payment review, and notification preferences.
- Review frontend screens for placeholder/toast-only actions and ensure controls either perform a real operation or clearly communicate that they are unavailable.
- Keep Firestore rules and indexes covered by emulator tests, including owner, non-owner, blocked-user, and unauthenticated cases.
- Keep the Android debug build healthy; define and test a separate signed release process before distribution.
- Keep project documentation synchronized with the actual code and workflows.
- Continue all code changes on the existing temporary branch, run applicable GitHub Actions checks, merge only after successful review/checks, then delete that temporary branch.

## Work requiring local server or real-device access — deferred

- Deploy/configure LiveKit Egress and Redis, mount a local recordings directory, and validate disk permissions and resource use.
- Exercise the complete live stream and replay flow against the owner's actual local LiveKit/API/PostgreSQL stack.
- Test camera, microphone, torch, camera switching, upload, deep links, and payments on physical Android devices.
- Perform production migration, deployment, backup/restore, or service restart operations.

## Safety boundary

No local containers, local files, local services, or production database should be changed during repository-only development. Any deployment, migration, or local infrastructure change requires the owner's explicit approval after development and validation are complete.
