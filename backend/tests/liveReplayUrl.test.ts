import assert from 'node:assert/strict';
import test from 'node:test';
import { createLiveReplayPresignedUrl } from '../src/utils/liveReplayUrl.js';

const config = {
  bucket: 'tokfxe-private',
  region: 'us-east-1',
  accessKey: 'test-access-key',
  secretKey: 'test-secret-key',
  forcePathStyle: false,
};

test('creates a short-lived signed AWS S3 playback URL without exposing the secret', () => {
  const result = createLiveReplayPresignedUrl(
    config,
    'replays/stream-123/final video.mp4',
    300,
    new Date('2026-12-23T12:00:00.000Z'),
  );
  const url = new URL(result.url);

  assert.equal(url.hostname, 'tokfxe-private.s3.us-east-1.amazonaws.com');
  assert.equal(url.pathname, '/replays/stream-123/final%20video.mp4');
  assert.equal(url.searchParams.get('X-Amz-Algorithm'), 'AWS4-HMAC-SHA256');
  assert.equal(url.searchParams.get('X-Amz-Expires'), '300');
  assert.equal(url.searchParams.get('X-Amz-SignedHeaders'), 'host');
  assert.match(url.searchParams.get('X-Amz-Signature') ?? '', /^[a-f0-9]{64}$/);
  assert.equal(result.expiresAt, '2026-12-23T12:05:00.000Z');
  assert.equal(result.url.includes(config.secretKey), false);
});

test('supports path-style S3-compatible storage endpoints', () => {
  const result = createLiveReplayPresignedUrl(
    {
      ...config,
      endpoint: 'http://127.0.0.1:9000',
      forcePathStyle: true,
    },
    'replays/stream-123/video.mp4',
    60,
    new Date('2026-12-23T12:00:00.000Z'),
  );
  const url = new URL(result.url);

  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.pathname, '/tokfxe-private/replays/stream-123/video.mp4');
  assert.equal(url.searchParams.get('X-Amz-Expires'), '60');
});

test('rejects unsafe object keys and excessive URL lifetimes', () => {
  assert.throws(() => createLiveReplayPresignedUrl(config, '../private.mp4'));
  assert.throws(() => createLiveReplayPresignedUrl(config, '/private.mp4'));
  assert.throws(() => createLiveReplayPresignedUrl(config, 'replays/a.mp4', 901));
});
