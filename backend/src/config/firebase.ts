import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

export function initializeFirebaseAdmin(projectId: string): Auth {
  const existingApp = getApps().find((app) => app.name === '[DEFAULT]');

  const app = existingApp ?? initializeApp({
    credential: applicationDefault(),
    projectId,
  });

  return getAuth(app);
}
