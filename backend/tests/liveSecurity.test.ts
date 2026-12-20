import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import express from 'express';
import { TokenVerifier, TrackSource, trackSourceToString } from 'livekit-server-sdk';
import type { Auth } from 'firebase-admin/auth';
import { createLiveRouter } from '../src/routes/live.js';
import {
  issueLiveKitParticipantToken,
  kickLiveKitParticipant,
  updateLiveKitParticipantPublishPermission,
} from '../src/utils/liveKitHelper.js';

function createMockAuth(uidByToken: Record<string, string>): Auth {
  return {
    async verifyIdToken(token: string) {
      const uid = uidByToken[token];
      if (!uid) throw new Error('Invalid token');
      return {
        uid,
        email: `${uid}@tokfxe.test`,
        email_verified: true,
      };
    },
  } as unknown as Auth;
}

test('issueLiveKitParticipantToken enforces least-privilege grants per role', async () => {
  const config = {
    serverUrl: 'wss://live.tokfxe.test',
    apiUrl: 'https://live.tokfxe.test',
    apiKey: 'devkey_tokfxe_123456',
    apiSecret: 'secret_tokfxe_super_secure_test_key_123456',
  };

  const verifier = new TokenVerifier(config.apiKey, config.apiSecret);

  const hostJwt = await issueLiveKitParticipantToken({
    config,
    roomName: 'tokfxe-room-1',
    userId: 1,
    firebaseUid: 'host-uid',
    username: 'hostuser',
    displayName: 'Host User',
    role: 'host',
    streamUid: 'stream-1',
    allowScreenShare: true,
  });
  const hostClaims = await verifier.verify(hostJwt);
  assert.equal(hostClaims.sub, 'u_1');
  assert.equal(hostClaims.video?.roomAdmin, true);
  assert.equal(hostClaims.video?.canPublish, true);
  assert.equal(hostClaims.video?.canSubscribe, true);
  assert.ok(
    (hostClaims.video?.canPublishSources as unknown as string[])?.includes(
      trackSourceToString(TrackSource.SCREEN_SHARE),
    ),
  );

  const guestJwt = await issueLiveKitParticipantToken({
    config,
    roomName: 'tokfxe-room-1',
    userId: 2,
    firebaseUid: 'guest-uid',
    username: 'guestuser',
    displayName: 'Guest User',
    role: 'guest',
    streamUid: 'stream-1',
  });
  const guestClaims = await verifier.verify(guestJwt);
  assert.equal(guestClaims.sub, 'u_2');
  assert.equal(guestClaims.video?.roomAdmin, false);
  assert.equal(guestClaims.video?.canPublish, true);
  assert.deepEqual(guestClaims.video?.canPublishSources as unknown as string[], [
    trackSourceToString(TrackSource.CAMERA),
    trackSourceToString(TrackSource.MICROPHONE),
  ]);

  const viewerJwt = await issueLiveKitParticipantToken({
    config,
    roomName: 'tokfxe-room-1',
    userId: 3,
    firebaseUid: 'viewer-uid',
    username: 'vieweruser',
    displayName: 'Viewer User',
    role: 'viewer',
    streamUid: 'stream-1',
  });
  const viewerClaims = await verifier.verify(viewerJwt);
  assert.equal(viewerClaims.sub, 'u_3');
  assert.equal(viewerClaims.video?.roomAdmin, false);
  assert.equal(viewerClaims.video?.canPublish, false);
  assert.deepEqual(viewerClaims.video?.canPublishSources ?? [], []);
});


test('LiveKit enforcement fails closed when server configuration is missing', async () => {
  const previous = {
    url: process.env.LIVEKIT_URL,
    key: process.env.LIVEKIT_API_KEY,
    secret: process.env.LIVEKIT_API_SECRET,
  };
  delete process.env.LIVEKIT_URL;
  delete process.env.LIVEKIT_API_KEY;
  delete process.env.LIVEKIT_API_SECRET;

  try {
    await assert.rejects(
      () => updateLiveKitParticipantPublishPermission({
        roomName: 'tokfxe-room-test',
        userId: 42,
        firebaseUid: 'guest-uid',
        username: 'guest',
        displayName: 'Guest',
        streamUid: 'stream-test',
        canPublish: false,
      }),
      /not configured/,
    );
    await assert.rejects(
      () => kickLiveKitParticipant('tokfxe-room-test', 42),
      /not configured/,
    );
  } finally {
    if (previous.url === undefined) delete process.env.LIVEKIT_URL;
    else process.env.LIVEKIT_URL = previous.url;
    if (previous.key === undefined) delete process.env.LIVEKIT_API_KEY;
    else process.env.LIVEKIT_API_KEY = previous.key;
    if (previous.secret === undefined) delete process.env.LIVEKIT_API_SECRET;
    else process.env.LIVEKIT_API_SECRET = previous.secret;
  }
});

test('live routes reject unauthenticated requests and malformed payloads', async (t) => {
  const app = express();
  app.use(express.json());
  app.use('/api/live', createLiveRouter(createMockAuth({ 'valid-token': 'uid-1' })));

  const server = createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}/api/live`;

  const unauthRes = await fetch(`${baseUrl}/streams`);
  assert.equal(unauthRes.status, 401);

  const badPollRes = await fetch(`${baseUrl}/streams/stream-1/polls`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer valid-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ question: 'سؤال', options: ['خيار واحد فقط'] }),
  });
  assert.equal(badPollRes.status, 400);

  const badSettingsRes = await fetch(`${baseUrl}/streams/stream-1/settings`, {
    method: 'PATCH',
    headers: {
      Authorization: 'Bearer valid-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ slowModeSeconds: 999 }),
  });
  assert.equal(badSettingsRes.status, 400);

  const badCommentRes = await fetch(`${baseUrl}/streams/stream-1/comments`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer valid-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text: '   ' }),
  });
  assert.equal(badCommentRes.status, 400);
});
