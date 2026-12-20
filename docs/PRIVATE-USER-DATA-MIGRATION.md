# Private user-data migration

This change removes email addresses from public `users/{uid}` documents and stores them in owner-only `privateUsers/{uid}` documents.

## Required rollout order

1. Schedule a short maintenance window so older clients cannot create new public profiles containing email addresses during migration.
2. Back up the Firebase/Firestore project.
3. From the `backend` directory, run the one-time migration with a service account that has Firestore read/write permissions:

   ```bash
   FIREBASE_PROJECT_ID=tok-fxe \
   GOOGLE_APPLICATION_CREDENTIALS=/secure/path/firebase-service-account.json \
   npm run migrate:private-user-data -- --apply
   ```

   The command is idempotent: it copies any remaining public profile email into `privateUsers/{uid}` and removes the email field from the public document. It does not print email addresses.
4. Verify that the migration completed and that no `users/{uid}` document still contains an `email` field. Do not deploy the new rules until this check passes.
5. Deploy the updated frontend and Firestore rules together during the maintenance window:

   ```bash
   firebase deploy --only firestore:rules
   ```

6. Re-enable normal traffic and test registration, sign-in, public profile lookup, and wallet account synchronization.

## Data access

- Public profile documents remain readable to signed-in users but must not contain email addresses.
- A user can read their own `privateUsers/{uid}` document.
- Clients cannot list, update, or delete private account documents.
- Backend Admin SDK access bypasses Firestore client rules and remains responsible for trusted server-side synchronization.

If the migration fails, keep the existing rules in place, investigate the error, and rerun the idempotent migration. Do not partially deploy the new rules.
