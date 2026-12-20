import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { initializeFirebaseAdmin } from '../config/firebase.js';

const projectId = process.env.FIREBASE_PROJECT_ID;

export async function migratePrivateUserData(): Promise<number> {
  if (!projectId) {
    throw new Error('FIREBASE_PROJECT_ID must be set explicitly; refusing to guess the target project.');
  }
  initializeFirebaseAdmin(projectId);
  const firestore = getFirestore();
  const users = await firestore.collection('users').get();
  let batch = firestore.batch();
  let pendingUsers = 0;
  let migratedUsers = 0;

  const commitBatch = async (): Promise<void> => {
    if (pendingUsers === 0) return;
    await batch.commit();
    batch = firestore.batch();
    pendingUsers = 0;
  };

  for (const userDocument of users.docs) {
    const data = userDocument.data();
    if (!Object.prototype.hasOwnProperty.call(data, 'email')) {
      continue;
    }

    const now = new Date().toISOString();
    if (typeof data.email === 'string' && data.email.trim().length > 0) {
      const privateUserRef = firestore.collection('privateUsers').doc(userDocument.id);
      batch.set(privateUserRef, {
        email: data.email.trim(),
        createdAt: typeof data.createdAt === 'string' ? data.createdAt : now,
        updatedAt: now,
      }, { merge: true });
    }
    batch.update(userDocument.ref, { email: FieldValue.delete() });

    pendingUsers += 1;
    migratedUsers += 1;

    // Two writes per account; stay safely below Firestore's 500-write batch limit.
    if (pendingUsers >= 200) {
      await commitBatch();
    }
  }

  await commitBatch();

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

if (isCliRun && !process.argv.includes('--apply')) {
  console.error('Refusing to modify Firestore without explicit --apply. Use --apply only after backup and project verification.');
  process.exitCode = 1;
} else if (isCliRun) {
  migratePrivateUserData()
    .then((count) => {
      console.info(`Private user-data migration completed. Accounts migrated: ${count}.`);
    })
    .catch((error: unknown) => {
      console.error('Private user-data migration failed.', error);
      process.exitCode = 1;
    });
}
