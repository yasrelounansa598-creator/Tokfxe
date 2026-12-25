# LiveKit cloud recordings and replays

Tok Fxe can record a live room as an MP4 through LiveKit Egress and store it in
a private S3-compatible bucket. Recording is optional and disabled by default;
a missing recording configuration must not prevent a live stream from starting.

## Backend environment

Add these settings to `backend/.env`:

```dotenv
LIVEKIT_EGRESS_ENABLED=true
LIVEKIT_EGRESS_S3_BUCKET=tokfxe-private-replays
LIVEKIT_EGRESS_S3_REGION=us-east-1
LIVEKIT_EGRESS_S3_ACCESS_KEY=replace_with_storage_access_key
LIVEKIT_EGRESS_S3_SECRET_KEY=replace_with_storage_secret_key
LIVEKIT_EGRESS_S3_ENDPOINT=
LIVEKIT_EGRESS_S3_FORCE_PATH_STYLE=false
```

For MinIO or another S3-compatible service, set the endpoint to its reachable
HTTPS endpoint and set `LIVEKIT_EGRESS_S3_FORCE_PATH_STYLE=true` when required
by that provider. A local-only endpoint such as `127.0.0.1` is not reachable
from public viewers; the playback endpoint must be reachable by the user's
browser.

Keep the bucket private. Grant the configured storage identity only the
required object permissions for the replay prefix (at minimum object upload
and read access for `replays/*`). Do not enable public bucket access.

## LiveKit deployment

- Enable and operate a LiveKit Egress service compatible with the deployed
  LiveKit Server version.
- Ensure Egress can reach the LiveKit Server and the configured object store.
- Configure the LiveKit webhook destination as
  `https://YOUR_API_HOST/api/live/webhook`.
- The webhook must use the same LiveKit API key/secret configured on Tok Fxe.
  The API verifies the LiveKit webhook authorization before changing replay
  state; do not expose an unauthenticated webhook.

## Database and application behavior

The backend migration runner discovers numbered SQL files automatically.
Before a future server update, back up PostgreSQL, deploy the code, then run
`npm run migrate` from the backend directory (or `npm run migrate:dev` in a
development checkout). Do not run migrations against production without a
backup and an approved maintenance step.

The application records an MP4 when Egress and storage are configured. A
completed replay becomes available only after a verified Egress completion
webhook. Playback URLs are short-lived signed URLs (up to 15 minutes); clients
must request a fresh URL after expiry. The current replay list is scoped to the
authenticated host's own account.

If Egress startup fails, the live broadcast continues and the replay is marked
failed rather than pretending a recording exists.

## Required acceptance tests

1. Start a stream and verify the replay row transitions from `starting` to
   `active`.
2. End the stream and verify Egress stops and the webhook changes the replay to
   `completed`.
3. Open the replay with a fresh signed URL, then verify an expired URL is
   refreshed by the API.
4. Send an invalid webhook signature and verify it cannot alter replay state.
5. Simulate Egress/storage failure and verify the live stream remains usable
   while the replay is marked failed.
6. End a stream while Egress is starting and verify no orphan recording keeps
   running.
