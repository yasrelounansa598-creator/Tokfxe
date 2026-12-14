# Manual CCP / BaridiMob coin top-ups

## Payment model

- Coin package catalogue prices are stored and displayed in USD.
- The backend converts each selected package to DZD using the administrator-managed USD/DZD rate.
- The exact rate, rounded DZD amount, and CCP destination details are snapshotted on the order. Later settings changes do not change an existing order.
- Users create an order, transfer the exact DZD amount, then submit sender name, transfer reference, and transfer date.
- A receipt URL is optional supporting evidence. A receipt image/link never credits coins by itself.
- Only an administrator can approve a submitted order after independently confirming the incoming transfer in the CCP / BaridiMob account.

## Order states

- `pending_payment`: order created; awaiting user transfer and submission.
- `submitted`: transfer details submitted; awaiting manual verification.
- `approved`: verified by an administrator; coins credited in one database transaction.
- `rejected`: administrator rejected the submitted transfer.
- `expired`: reserved for a future expiry workflow; no automatic expiry job is included yet.

## Required administrator authorization

The API checks the Firebase Auth user's custom claim `admin === true` using Firebase Admin SDK. The client-side `isAdmin` flag is not accepted as authorization.

Grant the claim only to a trusted operator from a secure environment using the Firebase Admin SDK and the correct Firebase project:

```ts
import { getAuth } from 'firebase-admin/auth';

await getAuth().setCustomUserClaims('FIREBASE_UID_HERE', { admin: true });
```

This replaces the user's existing custom claims object. If the project already uses other custom claims, merge them before setting. The user must refresh their Firebase ID token after the claim is changed.

## API endpoints

All endpoints require a valid Firebase ID token.

- `GET /api/manual-payments/config`
- `GET /api/manual-payments/packages`
- `POST /api/manual-payments/orders` with `{ "packageId": "coins-70" }`
- `POST /api/manual-payments/orders/:id/submit`
- `GET /api/manual-payments/orders/mine`
- Admin: `PUT /api/manual-payments/admin/settings`
- Admin: `GET /api/manual-payments/admin/orders?status=submitted`
- Admin: `POST /api/manual-payments/admin/orders/:id/approve`
- Admin: `POST /api/manual-payments/admin/orders/:id/reject`

## Deployment checklist

1. Back up PostgreSQL before applying migration `006_manual_ccp_payments.sql`.
2. Build and deploy the backend and frontend from the reviewed release commit.
3. Apply migrations from the backend directory using the existing migration runner.
4. Grant the Firebase admin custom claim from a secure trusted environment.
5. Configure the USD/DZD rate, payment method, account holder, and destination in the admin panel.
6. Keep payments disabled until the CCP account is approved for the intended commercial activity and the destination details have been verified.
7. Test a low-value transfer end-to-end before enabling public purchases.

No payment destination or personal CCP identifier is stored in source control. No production migration, deployment, or real-money test is performed by this change.

## API abuse protection

The manual-payment router first applies a 3,000 requests/minute IP-based safety cap before Firebase token verification. After authentication, it applies per-user fixed-window limits: 120 requests/minute across the router, 60/minute for read routes, 5/minute for order creation and transfer submission, and 30/minute for administrator routes. The in-process store is bounded and resets automatically after each window. Because limits are process-local, deployments with multiple API replicas must use a shared rate-limit store or equivalent trusted reverse-proxy limits.


## Continuous integration coverage

The Web Build workflow installs and compiles the backend, then runs the complete ordered migration set against a clean PostgreSQL 16 service. It runs the migration command a second time to verify that the migration runner safely skips already-applied files. This validates schema creation in CI only; it does not migrate a production database.


## Frontend-to-backend connection

The wallet UI uses `VITE_TOKFXE_API_URL` as an optional API origin. When it is unset, the browser calls the same origin at `/api/manual-payments`. This is the intended self-hosted setup: the repository's `nginx.conf` proxies `/api/` to `tokfxe-api:8091` on the private Docker network.

A Vercel preview is only a frontend deployment. It cannot reach an API bound to `127.0.0.1:8091` on a private server. To test the preview against a remote backend, configure `VITE_TOKFXE_API_URL` at Vercel build time to the public HTTPS API origin, allow that exact preview origin in backend CORS, and expose the API securely. Do not expose PostgreSQL or Firebase service-account files. If the frontend is served through the local Tokfxe Nginx proxy, leave `VITE_TOKFXE_API_URL` empty.
