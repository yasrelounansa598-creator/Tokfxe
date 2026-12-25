import assert from 'node:assert/strict';
import test from 'node:test';
import { createCloudinaryUploadSignature } from '../src/utils/cloudinarySignature.js';

test('Cloudinary signatures are stable for the same upload parameters', () => {
  const input = {
    folder: 'tokfxe/videos/user-123',
    publicId: 'media-123',
    timestamp: 1_800_000_000,
    uploadPreset: 'tokfxe-images-signed',
    apiSecret: 'test-secret',
  };
  const first = createCloudinaryUploadSignature(input);
  const second = createCloudinaryUploadSignature(input);
  assert.equal(first, second);
  assert.match(first, /^[a-f0-9]{40}$/);
});

test('Cloudinary signatures change when the secret or upload target changes', () => {
  const input = {
    folder: 'tokfxe/videos/user-123',
    publicId: 'media-123',
    timestamp: 1_800_000_000,
    uploadPreset: 'tokfxe-images-signed',
    apiSecret: 'test-secret',
  };
  const signature = createCloudinaryUploadSignature(input);
  assert.notEqual(signature, createCloudinaryUploadSignature({ ...input, apiSecret: 'another-secret' }));
  assert.notEqual(signature, createCloudinaryUploadSignature({ ...input, publicId: 'media-456' }));
  assert.notEqual(signature, createCloudinaryUploadSignature({ ...input, uploadPreset: 'tokfxe-videos-signed' }));
});

test('Cloudinary signatures reject incomplete input', () => {
  assert.throws(() => createCloudinaryUploadSignature({
    folder: '',
    publicId: 'media-123',
    timestamp: 1_800_000_000,
    uploadPreset: 'tokfxe-images-signed',
    apiSecret: 'test-secret',
  }));
});
