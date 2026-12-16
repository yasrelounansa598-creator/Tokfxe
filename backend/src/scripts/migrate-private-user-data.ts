import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { initializeFirebaseAdmin } from '../config/firebase.js';

const projectId = process.env.FIREBASE_PROJECT_ID || 'tok-fxe';
initializeFirebaseAdmin(projectId);

const MAX_USERS_PER_BATCH = 200;

export async function migratePrivateUserData(): Promise<number> {
  const firestore = getFirestore();
  const users = await firestore.collection('users').get();
  const candidates = users.docs.filter((document) =>
    Object.prototype.hasOwnProperty.call(document.data(), 'email')
  );
  let migratedUsers = 0;

  for (let offset = 0; offset < candidates.length; offset += MAX_USERS_PER_BATCH) {
    const chunk = candidates.slice(offset, offset + MAX_USERS_PER_BATCH);
    const privateRefs = chunk.map((document) =>
      firestore.collection('privateUsers').doc(document.id)
    );
    const privateSnapshots = await firestore.getAll(...privateRefs);
    const batch = firestore.batch();

    for (let index = 0; index < chunk.length; index += 1) {
      const userDocument = chunk[index];
      const data = userDocument.data();
      const legacyEmail = data.email;

      // Never delete malformed legacy data without first handling it explicitly.
      if (legacyEmail != null && typeof legacyEmail !== 'string') {
        throw new Error(
          `Cannot migrate users/${userDocument.id}: legacy email field is not a string.`
        );
      }

      const email = typeof legacyEmail === 'string' ? legacyEmail.trim() : '';
      const privateRef = privateRefs[index];
      const privateData = privateSnapshots[index].data();
      const existingPrivateEmail =
        typeof privateData?.email === 'string' && privateData.email.trim().length > 0;

      // Preserve an already-migrated/private email instead of overwriting it
      // with a potentially stale value left in the public profile.
      if (email && !existingPrivateEmail) {
        const now = new Date().toISOString();
        batch.set(privateRef, {
          email,
          createdAt:
            typeof privateData?.createdAt === 'string'
              ? privateData.createdAt
              : typeof data.createdAt === 'string'
                ? data.createdAt
                : now,
          updatedAt: now,
        }, { merge: true });
      }

      batch.update(userDocument.ref, { email: FieldValue.delete() });
      migratedUsers += 1;
    }

    // At most two writes per user (400 writes), below Firestore's 500-write limit.
    await batch.commit();
  }

  const verificationSnapshot = await firestore.collection('users').get();
  const remainingPublicEmails = verificationSnapshot.docs.filter((document) =>
    Object.prototype.hasOwnProperty.call(document.data(), 'email')
  );
  if (remainingPublicEmails.length > 0) {
    throw new Error(
      `Verification failed: ${remainingPublicEmails.length} public user documents still contain an email field.`
    );
  }

  return migratedUsers;
}

const isCliRun = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCliRun) {
  migratePrivateUserData()
    .then((count) => {
      console.info(`Private user-data migration completed. Accounts migrated: ${count}.`);
    })
    .catch((error: unknown) => {
      console.error('Private user-data migration failed.', error);
      process.exitCode = 1;
    });
}
