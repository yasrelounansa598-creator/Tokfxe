import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import express from 'express';
import type { Auth } from 'firebase-admin/auth';
import { createMediaRouter } from '../src/routes/media.js';
import { createCloudinaryUploadSignature } from '../src/utils/cloudinarySignature.js';

function mockAuth(): Auth {
  return {
    async verifyIdToken(token: string) {
      if (token !== 'valid-token') throw new Error('Invalid token');
      return {
        uid: 'firebase-user-123',
        email: 'user@example.test',
        email_verified: true,
      };
    },
  } as unknown as Auth;
}

async function withServer(
  router: ReturnType<typeof createMediaRouter>,
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const app = express();
  app.use(express.json());
  app.use('/api/media', router);
  const server = createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    await run(`http://127.0.0.1:${address.port}/api/media`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

test('media signature endpoint requires Firebase authentication', async () => {
  await withServer(createMediaRouter(mockAuth(), {
    cloudName: 'tokfxe',
    apiKey: 'test-api-key',
    apiSecret: 'test-api-secret',
    videoPreset: 'tokfxe-videos-signed',
    imagePreset: 'tokfxe-images-signed',
    audioPreset: 'tokfxe-audio-signed',
  }), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/cloudinary/signature`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder: 'videos' }),
    });
    assert.equal(response.status, 401);
  });
});

test('media signature is scoped to the authenticated user and signed preset', async () => {
  await withServer(createMediaRouter(mockAuth(), {
    cloudName: 'tokfxe',
    apiKey: 'test-api-key',
    apiSecret: 'test-api-secret',
    videoPreset: 'tokfxe-videos-signed',
    imagePreset: 'tokfxe-images-signed',
    audioPreset: 'tokfxe-audio-signed',
  }), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/cloudinary/signature`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ folder: 'videos' }),
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');

    const payload = await response.json() as {
      cloudName: string;
      apiKey: string;
      timestamp: number;
      signature: string;
      uploadPreset: string;
      folder: string;
      publicId: string;
    };
    assert.equal(payload.cloudName, 'tokfxe');
    assert.equal(payload.apiKey, 'test-api-key');
    assert.equal(payload.uploadPreset, 'tokfxe-videos-signed');
    assert.equal(payload.folder, 'tokfxe/videos/firebase-user-123');
    assert.match(payload.publicId, /^media_[0-9a-f-]{36}$/);
    assert.equal(
      payload.signature,
      createCloudinaryUploadSignature({
        folder: payload.folder,
        publicId: payload.publicId,
        timestamp: payload.timestamp,
        uploadPreset: payload.uploadPreset,
        apiSecret: 'test-api-secret',
      }),
    );
  });
});

test('media signature endpoint fails closed when Cloudinary settings are missing', async () => {
  await withServer(createMediaRouter(mockAuth(), {
    cloudName: 'tokfxe',
    apiKey: 'test-api-key',
  }), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/cloudinary/signature`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ folder: 'photos' }),
    });
    assert.equal(response.status, 503);
  });
});

test('media signature endpoint rejects unsupported upload categories', async () => {
  await withServer(createMediaRouter(mockAuth(), {
    cloudName: 'tokfxe',
    apiKey: 'test-api-key',
    apiSecret: 'test-api-secret',
    imagePreset: 'tokfxe-images-signed',
  }), async (baseUrl) => {
    const response = await fetch(`${baseUrl}/cloudinary/signature`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ folder: 'documents' }),
    });
    assert.equal(response.status, 400);
  });
});
