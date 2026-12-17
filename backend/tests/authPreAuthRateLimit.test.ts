import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import test from 'node:test';
import { createServer } from 'node:http';
import { rateLimit } from 'express-rate-limit';
import { authPreAuthRateLimitOptions } from '../src/middleware/authPreAuthRateLimit.js';

test('pre-auth limiter ignores spoofed forwarding headers and counts failed auth only', async (t) => {
  const app = express();
  app.set('trust proxy', false);
  app.use(rateLimit(authPreAuthRateLimitOptions(2)));
  app.get('/auth', (req, res) => {
    res.status(req.query.success === '1' ? 200 : 401).json({ ip: req.ip });
  });

  const server = createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const endpoint = `http://127.0.0.1:${address.port}/auth`;

  const first = await fetch(endpoint, { headers: { 'X-Forwarded-For': '198.51.100.10', 'X-Real-IP': '198.51.100.10' } });
  const firstBody = await first.json() as { ip: string };
  const second = await fetch(endpoint, { headers: { 'X-Forwarded-For': '203.0.113.20', 'X-Real-IP': '203.0.113.20' } });
  const secondBody = await second.json() as { ip: string };
  assert.equal(first.status, 401);
  assert.equal(second.status, 401);
  assert.equal(firstBody.ip, secondBody.ip, 'untrusted forwarding headers must not create separate IP buckets');

  const blocked = await fetch(endpoint, { headers: { 'X-Forwarded-For': '192.0.2.30' } });
  assert.equal(blocked.status, 429, 'failed authentication attempts share the bounded proxy bucket');
});

test('successful authentication responses do not consume the pre-auth failure budget', async (t) => {
  const app = express();
  app.set('trust proxy', false);
  app.use(rateLimit(authPreAuthRateLimitOptions(1)));
  app.get('/auth', (req, res) => res.status(req.query.success === '1' ? 200 : 401).end());

  const server = createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const endpoint = `http://127.0.0.1:${address.port}/auth`;

  assert.equal((await fetch(endpoint + '?success=1')).status, 200);
  assert.equal((await fetch(endpoint + '?success=1')).status, 200);
  assert.equal((await fetch(endpoint)).status, 401);
  assert.equal((await fetch(endpoint)).status, 429);
});
