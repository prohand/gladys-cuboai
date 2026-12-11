import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AUTH_ERRORS,
  CuboAiAuthError,
  CuboAiClient,
  decodeJwtSub,
  parseCameras,
} from '../src/cuboai/client.js';
import { createMemoryTokenStore, createTokenStore } from '../src/cuboai/tokenStore.js';
import { createFakeCloud, JPEG } from './helpers/fakeCloud.js';

const EMAIL = 'parent@example.com';
const PASSWORD = 'correct horse';

function makeClient(cloud, { store = createMemoryTokenStore(), now, ...credentials } = {}) {
  const client = new CuboAiClient({ fetch: cloud.fetch, tokenStore: store, now });
  client.setCredentials({ email: EMAIL, password: PASSWORD, ...credentials });
  return { client, store };
}

test('signs in through Cognito SRP and the CuboAi login, then stores the session', async () => {
  const cloud = createFakeCloud();
  const { client, store } = makeClient(cloud);
  const cameras = await client.getCameras();
  assert.deepEqual(cameras, [
    { deviceId: 'CB01AAAA', name: 'Emma' },
    { deviceId: 'CB02BBBB', name: null },
  ]);
  assert.equal(cloud.logins, 1);
  assert.deepEqual(store.value, {
    email: EMAIL,
    access_token: cloud.accessToken,
    refresh_token: cloud.refreshToken,
  });
});

test('a stored session of the same account is reused without signing in', async () => {
  const cloud = createFakeCloud();
  await makeClient(cloud).client.getCameras();
  const store = createMemoryTokenStore({
    email: 'PARENT@example.com',
    access_token: cloud.accessToken,
    refresh_token: cloud.refreshToken,
  });
  const { client } = makeClient(cloud, { store });
  await client.getCameras();
  assert.equal(cloud.logins, 1, 'no second sign-in');
});

test('the session of another account is ignored', async () => {
  const cloud = createFakeCloud();
  const store = createMemoryTokenStore({
    email: 'someone@else.com',
    access_token: 'x',
    refresh_token: 'y',
  });
  await makeClient(cloud, { store }).client.getCameras();
  assert.equal(cloud.logins, 1);
  assert.equal(store.value.email, EMAIL);
});

test('an expired access token is renewed with the refresh token', async () => {
  const cloud = createFakeCloud();
  const { client } = makeClient(cloud);
  await client.getCameras();
  cloud.expireAccessToken();
  await client.getCameras();
  assert.equal(cloud.logins, 1, 'renewed, not signed in again');
  assert.equal(client.tokens.access_token, cloud.accessToken);
});

test('a refused refresh token falls back to a full sign-in', async () => {
  const cloud = createFakeCloud();
  const { client } = makeClient(cloud);
  await client.getCameras();
  cloud.expireAccessToken();
  cloud.refusedRefresh = true;
  await client.getCameras();
  assert.equal(cloud.logins, 2);
});

test('a wrong password is reported as invalid credentials', async () => {
  const cloud = createFakeCloud();
  const { client } = makeClient(cloud, { password: 'wrong' });
  await assert.rejects(client.getCameras(), (err) => {
    assert.ok(err instanceof CuboAiAuthError);
    assert.equal(err.code, AUTH_ERRORS.INVALID_CREDENTIALS);
    assert.doesNotMatch(err.message, /wrong/, 'the password never reaches a message');
    return true;
  });
});

test('missing credentials are reported before any request', async () => {
  const cloud = createFakeCloud();
  const { client } = makeClient(cloud, { email: '', password: '' });
  await assert.rejects(client.getCameras(), { code: AUTH_ERRORS.MISSING_CREDENTIALS });
  assert.equal(cloud.calls.length, 0);
});

test('SMS two-factor: a first attempt opens the challenge, the code answers it', async () => {
  let now = Date.parse('2026-12-11T20:00:00Z');
  const cloud = createFakeCloud({ mfa: 'SMS_MFA', mfaCode: '654321' });
  const { client } = makeClient(cloud, { now: () => now });
  await assert.rejects(client.getCameras(), { code: AUTH_ERRORS.MFA_REQUIRED });
  assert.equal(cloud.mfaChallenges, 1);

  now += 60_000;
  client.setCredentials({ email: EMAIL, password: PASSWORD, mfaCode: '654 321' });
  await client.getCameras();
  assert.equal(cloud.mfaChallenges, 1, 'the open challenge was answered, no new SMS');
  assert.equal(cloud.logins, 1);
});

test('SMS two-factor: an expired challenge sends a new code', async () => {
  let now = Date.parse('2026-12-11T20:00:00Z');
  const cloud = createFakeCloud({ mfa: 'SMS_MFA' });
  const { client } = makeClient(cloud, { now: () => now });
  await assert.rejects(client.getCameras(), { code: AUTH_ERRORS.MFA_REQUIRED });
  now += 10 * 60_000;
  client.setCredentials({ email: EMAIL, password: PASSWORD, mfaCode: '123456' });
  await assert.rejects(client.getCameras(), { code: AUTH_ERRORS.MFA_REQUIRED });
  assert.equal(cloud.mfaChallenges, 2);
});

test('authenticator app: the code of the configuration answers at once', async () => {
  const cloud = createFakeCloud({ mfa: 'SOFTWARE_TOKEN_MFA', mfaCode: '111222' });
  const { client } = makeClient(cloud, { mfaCode: '111222' });
  await client.getCameras();
  assert.equal(cloud.logins, 1);
});

test('a wrong two-factor code is reported', async () => {
  const cloud = createFakeCloud({ mfa: 'SOFTWARE_TOKEN_MFA', mfaCode: '111222' });
  const { client } = makeClient(cloud, { mfaCode: '999999' });
  await assert.rejects(client.getCameras(), { code: AUTH_ERRORS.INVALID_MFA_CODE });
});

test('the alert timeline is walked page by page', async () => {
  const cloud = createFakeCloud();
  for (let i = 0; i < 5; i += 1) {
    cloud.addAlert({ id: `a${i}`, ts: 1_000 + i * 10 });
  }
  const { client } = makeClient(cloud);
  const alerts = await client.getAlerts(900);
  assert.deepEqual(
    alerts.map((alert) => alert.id),
    ['a0', 'a1', 'a2', 'a3', 'a4'],
  );
});

test('the state and the subscriptions are read', async () => {
  const cloud = createFakeCloud();
  const { client } = makeClient(cloud);
  assert.equal(await client.getCameraState('CB01AAAA'), 'online');
  assert.equal(await client.getCameraState('CB02BBBB'), 'offline');
  const [subscription] = await client.getSubscriptions();
  assert.equal(subscription.service_id, 'Premium');
});

test('alert photos are downloaded from the CuboAi storage only', async () => {
  const cloud = createFakeCloud();
  cloud.addAlert({ id: 'p1', ts: 1_000 });
  const { client } = makeClient(cloud);
  const image = await client.downloadImage(cloud.alerts[0].image);
  assert.deepEqual(image, JPEG);
  await assert.rejects(client.downloadImage('https://evil.example/x.jpg'), /outside getcubo\.com/);
  await assert.rejects(client.downloadImage('http://eu-storage.getcubo.com/x.jpg'), /outside/);
});

test('parseCameras keeps the cameras without a profile and drops duplicates', () => {
  assert.deepEqual(
    parseCameras({
      data: [{ device_id: 'A' }, { device_id: 'A' }, {}],
      profiles: [
        { device_id: 'A', profile: '{"baby":" Léo "}' },
        { device_id: 'B', profile: '{"baby":"Zoé"}' },
      ],
    }),
    [
      { deviceId: 'A', name: 'Léo' },
      { deviceId: 'B', name: 'Zoé' },
    ],
  );
  assert.deepEqual(parseCameras(null), []);
});

test('decodeJwtSub reads the account id of an ID token', () => {
  const token = `x.${Buffer.from('{"sub":"abc"}').toString('base64url')}.y`;
  assert.equal(decodeJwtSub(token), 'abc');
  assert.throws(() => decodeJwtSub('nope'), /Malformed/);
});

test('the file token store keeps the session under the data directory, private', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cuboai-'));
  try {
    const store = createTokenStore(dir);
    assert.equal(await store.load(), null);
    await store.save({ email: EMAIL, access_token: 'a', refresh_token: 'r' });
    assert.deepEqual(await store.load(), { email: EMAIL, access_token: 'a', refresh_token: 'r' });
    const file = join(dir, 'cuboai-session.json');
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    assert.doesNotMatch(await readFile(file, 'utf8'), new RegExp(PASSWORD));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
