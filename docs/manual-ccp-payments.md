# Manual CCP / BaridiMob coin top-ups on the existing self-hosted server

## Payment model

- This is a direct postal-transfer workflow. It does not integrate with a bank card gateway or an external payment processor.
- The administrator enters the recipient's approved CCP/RIP receiving details in the Tokfxe admin panel. The account holder and transfer instructions are displayed to the buyer for that order.
- Coin package catalogue prices are stored and displayed in USD. The backend converts each selected package to DZD using the administrator-managed USD/DZD rate.
- The exact rate, rounded DZD amount, and CCP destination details are snapshotted on the order. Later settings changes do not change an existing order.
- Users create an order, transfer the exact DZD amount using an available postal transfer channel such as BaridiMob, then submit sender name, transfer reference, and transfer date.
- A receipt URL is optional supporting evidence. A receipt image/link never credits coins by itself.
- Only an administrator can approve a submitted order after independently confirming the incoming transfer in the official CCP/BaridiMob account history.

## Important limits

- This implementation records and verifies payment orders; it does not connect to BaridiMob and cannot read the CCP account automatically.
- Do not request or store a BaridiMob PIN, OTP, card PIN, password, or login credential. Only publish the recipient details required to make a transfer.
- Do not enable public collection on a personal CCP account until Algérie Poste confirms that the account may be used for the intended commercial activity.
- Coins are in-app digital credits and are not cash, a bank deposit, or a redeemable balance. Do not offer cash withdrawal or user-to-user cash transfers through this feature unless the required legal and provider approvals are obtained.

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

## Self-hosted deployment on the existing local server

This release is designed to run on the user's current Docker host. It does not require Vercel or a new server.

1. Back up PostgreSQL before applying migration `006_manual_ccp_payments.sql`.
2. Start PostgreSQL and the API with the existing `docker-compose.backend.yml` and `backend/.env` configuration.
3. Apply migrations from the backend directory using the existing migration runner; do not run migrations before making a database backup.
4. Start/rebuild the existing frontend with `docker-compose.yml`. The frontend Nginx container shares the private `tokfxe-backend-network` with the API and proxies `/api/` to `tokfxe-api:8091`.
5. Leave `VITE_TOKFXE_API_URL` unset for this same-origin self-hosted setup. Do not expose port `8091` or PostgreSQL port `5432) publicly.
6. Verify locally: `http://127.0.0.1:8090/health` should return `ok`; `/api/manual-payments/config` should return HTTP 401 without a Firebase token, confirming that the protected API route is reachable.
7. For public access while keeping the server local, publish only the frontend/Nginx entry point (port `8090`) through a secure HTTPS tunnel or reverse proxy. The API remains private behind Nginx. A temporary Cloudflare Quick Tunnel URL changes when the tunnel process stops; a named tunnel and controlled hostname are required for a stable address.
8. Grant the Firebase admin custom claim from a secure trusted environment.
9. Configure the USD/DZD rate, account holder, approved CCP/RIP destination, and transfer instructions in the admin panel. Keep payments disabled until the account use is confirmed with Algérie Poste.
10. Test a low-value transfer end-to-end. Check the actual incoming credit in the official CCP/BaridiMob transaction history before approving.

No payment destination, personal CCP identifier, password, PIN, OTP, or service-account key is stored in source control. No production migration, deployment, or real-money test is performed by a code change alone.


- Keep the Firebase Admin service-account JSON outside the public repository. The Docker Compose service mounts it read-only using `TOKFXE_FIREBASE_SERVICE_ACCOUNT_FILE`; set that variable in the root `.env` file, or use the default file under `$HOME/.config/tokfxe/`.

## API abuse protection

The manual-payment router first applies a 3,000 requests/minute IP-based safety cap before Firebase token verification. After authentication, it applies per-user fixed-window limits: 120 requests/minute across the router, 60/minute for read routes, 5/minute for order creation and transfer submission, and 30/minute for administrator routes. The in-process store is bounded and resets automatically after each window. Because limits are process-local, deployments with multiple API replicas must use a shared rate-limit store or equivalent trusted reverse-proxy limits.

## Continuous integration coverage

The Web Build workflow installs and compiles the backend, then runs the complete ordered migration set against a clean PostgreSQL 16 service. It runs the migration command a second time to verify that the migration runner safely skips already-applied files. This validates schema creation in CI only; it does not migrate the local/production database.
