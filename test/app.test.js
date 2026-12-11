// The whole integration wired on the SDK's fake Gladys: connection, status,
// manifest action, scene actions, widgets and configuration updates.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { createApp } from '../src/app.js';
import { CuboAiClient } from '../src/cuboai/client.js';
import { createMemoryTokenStore } from '../src/cuboai/tokenStore.js';
import { alertImageKey } from '../src/coordinator.js';
import { createFakeCloud } from './helpers/fakeCloud.js';
import { EMAIL, NOW_SECONDS, PASSWORD } from './helpers/setup.js';

// Let the pending promise callbacks run.
const flush = () => new Promise((resolve) => setImmediate(resolve));

async function start({ config = { email: EMAIL, password: PASSWORD }, cloudOptions } = {}) {
  const cloud = createFakeCloud(cloudOptions);
  const now = () => NOW_SECONDS * 1000;
  const client = new CuboAiClient({
    fetch: cloud.fetch,
    tokenStore: createMemoryTokenStore(),
    now,
  });
  const gladys = createFakeGladys({ config });
  const app = createApp(gladys, { client, now });
  await gladys.connect();
  return { cloud, gladys, app };
}

test('on connection: signs in, publishes the cameras and reports connected', async (t) => {
  const { gladys, app } = await start();
  t.after(() => app.stop());
  assert.equal(gladys.fake.discoveredDevices.length, 2);
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.ok(gladys.fake.widgetRefreshes.length > 0, 'open dashboards re-sync');
});

test('without credentials: disconnected, with a message in the four languages', async (t) => {
  const { gladys, app, cloud } = await start({ config: {} });
  t.after(() => app.stop());
  assert.equal(cloud.calls.length, 0);
  const status = gladys.fake.connectionStatus;
  assert.equal(status.connected, false);
  for (const lang of ['en', 'fr', 'de', 'es']) {
    assert.ok(status.message[lang], `message.${lang}`);
  }
});

test('a two-factor account: the code saved within 3 minutes completes the sign-in', async (t) => {
  const { gladys, app, cloud } = await start({
    cloudOptions: { mfa: 'SMS_MFA', mfaCode: '424242' },
  });
  t.after(() => app.stop());
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /Two-factor/);

  await gladys.fake.configUpdated({ email: EMAIL, password: PASSWORD, mfa_code: '424242' });
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.equal(cloud.mfaChallenges, 1);
});

test('the test_connection action reports the cameras', async (t) => {
  const { gladys, app } = await start();
  t.after(() => app.stop());
  const ack = await gladys.fake.action('test_connection', {});
  assert.equal(ack.success, true);
  assert.equal(ack.data.message.fr, 'Connecté : 2 caméra(s), 1 en ligne.');
  assert.equal(ack.data.message.de, 'Verbunden: 2 Kamera(s), 1 online.');
});

test('the test_connection action explains a refused password', async (t) => {
  const { gladys, app } = await start({ config: { email: EMAIL, password: 'nope' } });
  t.after(() => app.stop());
  const ack = await gladys.fake.action('test_connection', {});
  assert.equal(ack.success, true, 'the explanation is shown under the button');
  assert.match(ack.data.message.en, /refused the email or the password/);
  assert.match(ack.data.message.es, /rechazó/);
});

test('scene actions, widget and images are served through the SDK', async (t) => {
  const { gladys, app, cloud } = await start();
  t.after(() => app.stop());
  cloud.addAlert({ id: 'cry', ts: NOW_SECONDS - 30 });

  const refresh = await gladys.fake.sceneAction('refresh', {});
  assert.deepEqual(refresh, {
    success: true,
    data: { outputs: { new_alerts: 1, online_cameras: 1 } },
  });
  assert.equal(gladys.fake.sceneEvents.length, 1);

  const device = gladys.externalIds('camera', 'CB01AAAA').device;
  const last = await gladys.fake.sceneAction('get_last_alert', { device });
  assert.equal(last.data.outputs.alert_type, 'cry');

  const widget = await gladys.fake.widgetGet('baby_monitor', { settings: { device } });
  assert.equal(widget.success, true);
  const image = await gladys.fake.widgetGetImage(alertImageKey('cry'));
  assert.equal(image.success, true);
  const camera = await gladys.fake.getImage({ external_id: device });
  assert.equal(camera.success, true);
  assert.match(camera.data.image, /^image\/jpg;base64,/);

  const tap = await gladys.fake.widgetAction('baby_monitor', 'refresh', {}, { settings: {} });
  assert.equal(tap.success, true);
});

test('a scan publishes the known cameras', async (t) => {
  const { gladys, app } = await start();
  t.after(() => app.stop());
  gladys.fake.discoveredDevices.length = 0;
  await gladys.fake.scanRequest();
  assert.equal(gladys.fake.discoveredDevices.length, 2);
});

test('the refresh timer follows the configured interval and stops on disconnection', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { gladys, app, cloud } = await start({
    config: { email: EMAIL, password: PASSWORD, poll_frequency: 120 },
  });
  const reads = () => cloud.calls.filter((c) => c.url.endsWith('/user/cameras')).length;
  assert.equal(reads(), 1);
  t.mock.timers.tick(119_000);
  assert.equal(reads(), 1);
  t.mock.timers.tick(1_000);
  await flush();
  assert.equal(reads(), 2, 'read again after 120 s');
  await gladys.disconnect();
  const before = reads();
  for (let i = 0; i < 5; i += 1) {
    t.mock.timers.tick(600_000);
    await flush();
  }
  assert.equal(reads(), before, 'no read after the disconnection');
  app.stop();
});
