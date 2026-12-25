import assert from 'node:assert/strict';
import test from 'node:test';
import { detectMediaMimeType } from '../../src/utils/mediaMime.js';

const blob = (...bytes: number[]) => new Blob([Uint8Array.from(bytes)]);

test('detects supported image formats from file bytes', async () => {
  assert.equal(await detectMediaMimeType(blob(0xff, 0xd8, 0xff, 0x00), 'photos'), 'image/jpeg');
  assert.equal(await detectMediaMimeType(blob(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), 'avatars'), 'image/png');
  assert.equal(await detectMediaMimeType(new Blob(['GIF89a']), 'photos'), 'image/gif');
  assert.equal(await detectMediaMimeType(new Blob(['RIFF0000WEBP']), 'photos'), 'image/webp');
});

test('detects supported audio and video containers from file bytes', async () => {
  assert.equal(await detectMediaMimeType(new Blob(['ID3']), 'audio'), 'audio/mpeg');
  assert.equal(await detectMediaMimeType(new Blob(['RIFF0000WAVE']), 'audio'), 'audio/wav');
  assert.equal(await detectMediaMimeType(new Blob(['OggS']), 'audio'), 'audio/ogg');
  assert.equal(await detectMediaMimeType(blob(0x1a, 0x45, 0xdf, 0xa3), 'videos'), 'video/webm');
  assert.equal(await detectMediaMimeType(blob(0x1a, 0x45, 0xdf, 0xa3), 'audio'), 'audio/webm');
  assert.equal(await detectMediaMimeType(new Blob(['0000ftypisom']), 'videos'), 'video/mp4');
  assert.equal(await detectMediaMimeType(new Blob(['0000ftypM4A ']), 'audio'), 'audio/mp4');
  assert.equal(await detectMediaMimeType(new Blob(['0000ftypqt  ']), 'videos'), 'video/quicktime');
});

test('rejects unknown and truncated file signatures', async () => {
  assert.equal(await detectMediaMimeType(new Blob(['not a media file']), 'videos'), null);
  assert.equal(await detectMediaMimeType(blob(0xff), 'photos'), null);
});
