import assert from 'node:assert/strict';
import test from 'node:test';
import type { Auth } from 'firebase-admin/auth';
import type { Request, Response } from 'express';
import { requireAuth } from '../src/middleware/requireAuth.js';

test('requireAuth checks Firebase token revocation for every authenticated request', async () => {
  let receivedToken = '';
  let receivedCheckRevoked: boolean | undefined;
  const auth = { verifyIdToken: async (token: string, checkRevoked?: boolean) => {
    receivedToken = token; receivedCheckRevoked = checkRevoked;
    return { uid: 'user-1', email: 'user@example.com', email_verified: true };
  } } as unknown as Auth;
  const state: { statusCode: number; body?: unknown } = { statusCode: 200 };
  const response = { locals: {}, status(code: number) { state.statusCode = code; return this; }, json(body: unknown) { state.body = body; return this; } } as unknown as Response;
  const request = { header: (name: string) => name.toLowerCase() === 'authorization' ? 'Bearer test-id-token' : undefined, path: '/api/auth/me', method: 'GET' } as unknown as Request;
  let nextCalls = 0;
  await requireAuth(auth)(request, response, () => { nextCalls += 1; });
  assert.equal(receivedToken, 'test-id-token');
  assert.equal(receivedCheckRevoked, true);
  assert.equal(nextCalls, 1);
  assert.deepEqual((response.locals as { authUser?: unknown }).authUser, { uid: 'user-1', email: 'user@example.com', emailVerified: true });
  assert.equal(state.statusCode, 200);
});
