import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import test from 'node:test';
import express from 'express';
import { TokenVerifier, TrackSource, trackSourceToString } from 'livekit-server-sdk';
import type { Auth } from 'firebase-admin/auth';
import { createLiveRouter } from '../src/routes/live.js';
import { getPool } from '../src/db/pool.js';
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

  const badLikeRes = await fetch(`${baseUrl}/streams/stream-1/like`, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer valid-token',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ count: 11 }),
  });
  assert.equal(badLikeRes.status, 400);
});


test('re-inviting an accepted live guest preserves their accepted state', {
  skip: process.env.CI_DATABASE_TEST !== 'true' || process.env.CI !== 'true',
}, async (t) => {
  const pool = getPool();
  const suffix = randomUUID().replaceAll('-', '').slice(0, 16);
  const hostUid = `live-host-${suffix}`;
  const guestUid = `live-guest-${suffix}`;
  const streamUid = `live-stream-${suffix}`;
  const userIds: string[] = [];
  let server: ReturnType<typeof createServer> | undefined;

  const insertUser = async (uid: string, label: string): Promise<string> => {
    const result = await pool.query(
      `INSERT INTO users(firebase_uid,username,username_lowercase,display_name,email)
       VALUES($1,$2,$3,$4,$5) RETURNING id`,
      [uid, `${label}-${suffix}`, `${label}-${suffix}`, label, `${uid}@tokfxe.test`],
    );
    const id = String(result.rows[0].id);
    userIds.push(id);
    return id;
  };

  try {
    const hostId = await insertUser(hostUid, 'livehost');
    const guestId = await insertUser(guestUid, 'liveguest');
    const stream = await pool.query(
      `INSERT INTO live_streams(stream_uid,host_id,title,room_name,status)
       VALUES($1,$2,'Guest state test',$3,'live') RETURNING id`,
      [streamUid, hostId, `room-${suffix}`],
    );
    await pool.query(
      `INSERT INTO live_stream_guests(stream_id,user_id,direction,status)
       VALUES($1,$2,'request','accepted')`,
      [stream.rows[0].id, guestId],
    );

    const app = express();
    app.use(express.json());
    app.use('/api/live', createLiveRouter(createMockAuth({ 'host-token': hostUid })));
    server = createServer(app);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');

    const response = await fetch(
      `http://127.0.0.1:${address.port}/api/live/streams/${streamUid}/guests/invite`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer host-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ targetUid: guestUid }),
      },
    );
    assert.equal(response.status, 201);
    const guest = await pool.query(
      'SELECT direction,status FROM live_stream_guests WHERE stream_id=$1 AND user_id=$2',
      [stream.rows[0].id, guestId],
    );
    assert.equal(guest.rows[0].status, 'accepted');
    assert.equal(guest.rows[0].direction, 'request');
  } finally {
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server?.close((error) => error ? reject(error) : resolve());
      });
    }
    if (streamUid) await pool.query('DELETE FROM live_streams WHERE stream_uid=$1', [streamUid]);
    if (userIds.length) await pool.query('DELETE FROM users WHERE id=ANY($1::bigint[])', [userIds]);
  }
});



test('live poll votes are single-use and cannot be recorded after poll closure', {
  skip: process.env.CI_DATABASE_TEST !== 'true' || process.env.CI !== 'true',
}, async (t) => {
  const pool = getPool();
  const suffix = randomUUID().replaceAll('-', '').slice(0, 16);
  const hostUid = `poll-host-${suffix}`;
  const voterUid = `poll-voter-${suffix}`;
  const secondVoterUid = `poll-voter-two-${suffix}`;
  const streamUid = `poll-stream-${suffix}`;
  const pollUid = `poll-${suffix}`;
  const userIds: string[] = [];
  let server: ReturnType<typeof createServer> | undefined;

  const insertUser = async (uid: string, label: string): Promise<string> => {
    const result = await pool.query(
      `INSERT INTO users(firebase_uid,username,username_lowercase,display_name,email)
       VALUES($1,$2,$3,$4,$5) RETURNING id`,
      [uid, `${label}-${suffix}`, `${label}-${suffix}`, label, `${uid}@tokfxe.test`],
    );
    const id = String(result.rows[0].id);
    userIds.push(id);
    return id;
  };

  try {
    const hostId = await insertUser(hostUid, 'pollhost');
    const voterId = await insertUser(voterUid, 'pollvoter');
    await insertUser(secondVoterUid, 'pollvoter2');
    const stream = await pool.query(
      `INSERT INTO live_streams(stream_uid,host_id,title,room_name,status,allow_polls)
       VALUES($1,$2,'Poll vote test',$3,'live',TRUE) RETURNING id`,
      [streamUid, hostId, `room-${suffix}`],
    );
    await pool.query(
      `INSERT INTO live_stream_polls(poll_uid,stream_id,created_by_user_id,question,options,status,ends_at)
       VALUES($1,$2,$3,'Choose one',$4::jsonb,'active',NOW() + INTERVAL '5 minutes')`,
      [pollUid, stream.rows[0].id, hostId, JSON.stringify([
        { id: 'option-a', label: 'Option A' },
        { id: 'option-b', label: 'Option B' },
      ])],
    );

    const app = express();
    app.use(express.json());
    app.use('/api/live', createLiveRouter(createMockAuth({
      'voter-token': voterUid,
      'second-voter-token': secondVoterUid,
    })));
    server = createServer(app);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const endpoint = `http://127.0.0.1:${address.port}/api/live/streams/${streamUid}/polls/${pollUid}/vote`;

    const firstVote = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer voter-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ optionId: 'option-a' }),
    });
    assert.equal(firstVote.status, 200);

    const duplicateVote = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer voter-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ optionId: 'option-b' }),
    });
    assert.equal(duplicateVote.status, 409);

    await pool.query(
      `UPDATE live_stream_polls SET status='closed',closed_at=NOW() WHERE poll_uid=$1`,
      [pollUid],
    );
    const voteAfterClosure = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer second-voter-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ optionId: 'option-b' }),
    });
    assert.equal(voteAfterClosure.status, 409);

    const storedVotes = await pool.query(
      'SELECT COUNT(*)::int AS count FROM live_poll_votes WHERE poll_id=(SELECT id FROM live_stream_polls WHERE poll_uid=$1)',
      [pollUid],
    );
    assert.equal(Number(storedVotes.rows[0].count), 1);
  } finally {
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server?.close((error) => error ? reject(error) : resolve());
      });
    }
    if (streamUid) await pool.query('DELETE FROM live_streams WHERE stream_uid=$1', [streamUid]);
    if (userIds.length) await pool.query('DELETE FROM users WHERE id=ANY($1::bigint[])', [userIds]);
  }
});
