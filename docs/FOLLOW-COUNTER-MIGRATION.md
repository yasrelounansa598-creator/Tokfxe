# Follow relationship rollout

The follow workflow uses the authenticated Tokfxe backend for every relationship mutation.

## What changes

- Clients can read follow relationships and pending requests for which they are participants.
- Clients cannot create, update, or delete documents in `follows` directly.
- `POST /api/follows` verifies the Firebase ID token and derives the actor UID from that token.
- The route is rate-limited to 30 actions per minute per authenticated account.
- Follow/unfollow, request acceptance/rejection, and follower removal run in a Firestore Admin SDK transaction.
- Active relationship changes update both user counters in the same transaction. Pending requests do not change counters.

## Required deployment order

1. Deploy the backend containing `POST /api/follows` and verify it is healthy.
2. Deploy the frontend that calls `/api/follows`.
3. Only then deploy the updated Firestore rules that deny direct client mutations of `follows`.
4. Verify with two test accounts: public follow/unfollow, private request/accept/reject, and remove follower. Confirm each active edge changes both counters exactly once and pending edges do not change counters.

Do not deploy deny-write rules before the backend and updated frontend are available. Older clients that still mutate follow documents directly will stop working once those rules are deployed.

## Safety

- No existing follow documents or user counters are migrated or deleted by this change.
- The endpoint rejects self-following and derives the actor from the verified token; it does not trust a caller-supplied actor UID.
- Firestore Admin SDK bypasses client rules, so access control is enforced in the authenticated route.
- This change does not repair historical counter drift. Reconciliation should be a separate audited operation after measuring existing relationship data.

## Frontend hosting and API URL

- Same-origin self-hosted deployment: leave `VITE_TOKFXE_API_URL` unset. The frontend Nginx proxy forwards `/api/` to the private `tokfxe-api:8091` service.
- Cross-origin hosting (for example, a Vercel frontend): set `VITE_TOKFXE_API_URL` to the public HTTPS base URL of the Tokfxe API, then rebuild/redeploy the frontend.
- On the backend, set `CORS_ORIGIN` to the exact frontend origin(s), separated by commas. Do not use a wildcard when credentials or authenticated requests are involved.
- Keep API port `8091` and PostgreSQL port `5432` private. Publish only a trusted HTTPS reverse-proxy/API endpoint; never expose the database or Firebase service-account file.
