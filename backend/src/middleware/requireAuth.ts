import type { RequestHandler } from 'express';
import type { Auth } from 'firebase-admin/auth';
import { logger } from '../utils/logger.js';

export interface AuthenticatedUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export function requireAuth(auth: Auth): RequestHandler {
  return async (req, res, next): Promise<void> => {
    const authorization = req.header('authorization');

    if (!authorization?.startsWith('Bearer ')) {
      res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authentication required',
        },
      });
      return;
    }

    const idToken = authorization.slice(7).trim();

    if (!idToken) {
      res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Authentication required',
        },
      });
      return;
    }

    try {
      const decodedToken = await auth.verifyIdToken(idToken, true);

      const user: AuthenticatedUser = {
        uid: decodedToken.uid,
        email: decodedToken.email ?? null,
        emailVerified: decodedToken.email_verified ?? false,
      };

      res.locals.authUser = user;
      next();
    } catch {
      logger.warn('Firebase ID token verification failed', {
        path: req.path,
        method: req.method,
      });

      res.status(401).json({
        error: {
          code: 'INVALID_TOKEN',
          message: 'Invalid or expired authentication token',
        },
      });
    }
  };
}
