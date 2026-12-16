# Tokfxe Completion Tracker

Last reviewed: 2026-12-15

This file records verified implementation status. A successful TypeScript/Vite build is not treated as proof that a user-facing feature is end-to-end complete.

## Verified work in the current development stack

- The web build workflow now runs on active branches and pull requests.
- The workflow type-checks the React application and backend, applies PostgreSQL migrations to a clean test database, runs the migrations a second time to verify idempotence, and builds the production web bundle.
- Firestore rules compilation runs in the emulator workflow for changes to rules/indexes.
- CodeQL and Android APK validation are configured to run on development branches and pull requests.
- Bundled demonstration MP4s are filtered from the local cache, Firestore feed conversion, and repost feed conversion.
- Explore search matches creator names, usernames, captions and hashtags; category filtering uses stable category keys.
- Explore has browser speech search (Arabic) and camera QR scanning where the browser supports those APIs. QR contents are placed into search and are not opened automatically.
- Explore recommends each actual creator once, avoids zero-view placeholders, and displays useful empty states when there are no accounts or posts.
- New accounts no longer receive seeded videos, comments, conversations, notifications, calls, reports, sample live rooms, replays, device sessions or fictional social counters.
- A missing signed-in user profile is represented by neutral guest defaults; authenticated profile data is loaded from Firebase rather than stale browser identity.
- The Create screen records actual camera and microphone media using MediaRecorder and passes the resulting file through the existing upload flow.
- The feed and inbox have designed empty states for the absence of posts, live rooms, conversations, call history or activity.
- User notification preferences are stored in Firestore, loaded with the signed-in profile, and validated by Firestore security rules. The activity feed now hides disabled notification categories.

## Critical remaining engineering work

### P0 — Live streaming end-to-end
- Backend LiveKit routes exist for stream creation, viewer tokens, comments and stream termination.
- The React application does not yet use the LiveKit client SDK to publish or subscribe to tracks. Start/join actions now report this limitation instead of creating local fake rooms, fake chat, fabricated viewers/likes/diamonds, or sample-video replays.
- Add and lock a compatible `livekit-client` dependency.
- Connect authenticated host creation to `POST /api/live/streams`, publish local camera/microphone tracks to the returned room, and subscribe viewers using the viewer-token endpoint.
- Implement real server-backed comments, viewer/like/diamond metrics, room termination and cleanup.
- Implement actual recording/egress storage before claiming replay support.
- Test host disconnect, viewer disconnect, token expiry, room cleanup, microphone/camera permissions and network interruption.

### P1 — Social and messaging completeness
- Verify follow, like, comment and repost notifications are created and delivered consistently across devices.
- Implement conversation mute/hide as user-scoped server preferences, not just UI messages or destructive deletion of shared conversation documents.
- Test direct-message media upload, message ordering, reconnects, call negotiation and permissions with two real accounts.
- Ensure privacy and block rules are enforced consistently in feed queries, profile views, search and direct messaging.

### P1 — Product UI
- Complete individual screen redesigns for Feed, Explore, Profile, Inbox, Create, Live, Wallet/Store, Settings and Admin.
- Validate RTL layout, keyboard/safe-area behavior, mobile and desktop breakpoints, reduced-motion support and long Arabic strings.
- Remove remaining placeholder controls or connect them to real services. Do not label a toast-only action as implemented.

### P1 — Android release path
- The installable APK workflow currently creates a Capacitor wrapper around the production web build.
- The separate legacy Kotlin/Compose source tree contains prototype screens and is not the same runtime as the Capacitor APK. Decide whether to retire it or implement it as a fully supported native client; do not treat the placeholder Compose screens as a finished mobile app.
- Verify the generated APK on a real Android device with Firebase auth, camera, microphone, upload, deep links and API access.

### P2 — Release and operations
- Run end-to-end tests against the actual local Nginx/API/PostgreSQL stack without replacing the existing containers or database.
- Verify Firebase rules and indexes against real role/owner scenarios, not only compilation.
- Add automated tests for payment order creation, duplicate transfer references, admin approval, wallet ledger idempotency and authorization.
- Keep database backups and a documented restore procedure before migrations or account maintenance.
- Do not merge stacked PRs or deploy until the relevant checks pass and the owner approves.

## Current branch structure

- PR #6: wallet/store design foundation.
- PR #7: manual CCP payments and shared application/backend fixes.
- PR #8: violet-blue full-app visual redesign, stacked on PR #7.

Keep PR #8 based on PR #7 until the stack is intentionally consolidated. Do not deploy from the design branch.
