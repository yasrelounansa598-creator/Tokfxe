import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Request, Response } from 'express';
import { userRateLimit } from '../src/middleware/userRateLimit.js';

function mockResponse(uid?: string) {
  const state = {
    statusCode: 200,
    body: undefined as unknown,
    headers: new Map<string, string>(),
  };
  const response = {
    locals: uid ? { authUser: { uid } } : {},
    setHeader(name: string, value: string) {
      state.headers.set(name, value);
      return this;
    },
    status(code: number) {
      state.statusCode = code;
      return this;
    },
    json(body: unknown) {
      state.body = body;
      return this;
    },
  } as unknown as Response;

  return { response, state };
}

test('userRateLimit allows requests up to the configured limit and rejects the next request', () => {
  const middleware = userRateLimit({
    scope: 'unit-test-' + randomUUID(),
    maxRequests: 1,
    windowMs: 60_000,
  });
  const { response, state } = mockResponse('user-' + randomUUID());
  let nextCalls = 0;

  middleware({} as Request, response, () => { nextCalls += 1; });
  assert.equal(nextCalls, 1);
  assert.equal(state.statusCode, 200);
  assert.equal(state.headers.get('X-RateLimit-Remaining'), '0');

  middleware({} as Request, response, () => { nextCalls += 1; });
  assert.equal(nextCalls, 1);
  assert.equal(state.statusCode, 429);
  assert.equal(state.headers.get('Retry-After') !== undefined, true);
});

test('userRateLimit keeps separate buckets for different authenticated users', () => {
  const middleware = userRateLimit({
    scope: 'unit-test-' + randomUUID(),
    maxRequests: 1,
    windowMs: 60_000,
  });
  const first = mockResponse('first-' + randomUUID());
  const second = mockResponse('second-' + randomUUID());
  let firstNext = 0;
  let secondNext = 0;

  middleware({} as Request, first.response, () => { firstNext += 1; });
  middleware({} as Request, second.response, () => { secondNext += 1; });

  assert.equal(firstNext, 1);
  assert.equal(secondNext, 1);
  assert.equal(first.state.statusCode, 200);
  assert.equal(second.state.statusCode, 200);
});

test('userRateLimit rejects requests without an authenticated user', () => {
  const middleware = userRateLimit({
    scope: 'unit-test-' + randomUUID(),
    maxRequests: 5,
    windowMs: 60_000,
  });
  const { response, state } = mockResponse();
  let nextCalls = 0;

  middleware({} as Request, response, () => { nextCalls += 1; });

  assert.equal(nextCalls, 0);
  assert.equal(state.statusCode, 401);
});
