# Private user-data migration

This change removes email addresses from public `users/{uid}` documents and stores them in owner-only `privateUsers/{uid}` documents.

## Required rollout order

1. Release the compatible frontend and Android APK first. Verify that registration stores email only in `privateUsers/{uid}` and reports Firestore profile-creation failures instead of showing false success. Do not enforce the new rules while older APKs are still allowed to register; require an app upgrade or disable legacy registration during the maintenance window.
2. Schedule a short maintenance window and back up the Firebase/Firestore project.
3. From the `backend` directory, run the one-time migration with a service account that has Firestore read/write permissions:

   ```bash
   npm run build
   FIREBASE_PROJECT_ID=tok-fxe \
   GOOGLE_APPLICATION_CREDENTIALS=/secure/path/firebase-service-account.json \
   npm run migrate:private-user-data
   ```

   For a local development run before building, use `npm run migrate:private-user-data:dev` instead. The migration command loads `backend/.env` automatically; explicit environment variables override values from that file.

   The command copies remaining public profile emails into `privateUsers/{uid}`, removes the email field from public documents, and verifies that no public email field remains. It does not print email addresses.
4. Verify the migration completed. Do not deploy the new rules until this check passes.
5. Deploy the updated frontend and Firestore rules together during the maintenance window:

   ```bash
   firebase deploy --only firestore:rules
   ```

6. Re-enable traffic only after confirming the minimum supported app version. Test registration, sign-in, public profile lookup, and wallet account synchronization.

## Data access

- Public profile documents remain readable to signed-in users but must not contain email addresses.
- A user can read their own `privateUsers/{uid}` document.
- Clients cannot list, update, or delete private account documents.
- Backend Admin SDK access bypasses Firestore client rules and remains responsible for trusted server-side synchronization.

If migration fails, keep existing rules in place, investigate, and rerun the idempotent migration. Do not partially deploy the new rules.

## Public-repository and local secret handling

- Keep the Firebase Admin service-account JSON outside the repository. The Docker Compose bind mount reads its host path from `TOKFXE_FIREBASE_SERVICE_ACCOUNT_FILE`; set it in the root `.env` file or use the default under `$HOME/.config/tokfxe/`.
- Never place service-account JSON, LiveKit API secrets, PostgreSQL passwords, signing keys, TLS private keys, or GitHub tokens in tracked files.
- If a credential was ever committed (even if later deleted), treat it as compromised: revoke/rotate it at its provider and remove it from Git history using a coordinated history rewrite. Deleting the current file alone does not remove historical copies.
- The Firebase Web API key in the client application is a public client identifier, not a service-account secret. Restrict it to the required APIs and allowed application origins in Google Cloud Console; enforce Firebase Security Rules and App Check independently.
