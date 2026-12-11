// The coordinator against the fake CuboAi cloud and the SDK's fake Gladys:
// devices, states, camera images, transports and scene events.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEVICE_TRANSPORTS } from '@gladysassistant/integration-sdk';
import { FEATURE } from '../src/devices/babyMonitor.js';
import { SCENE_TRIGGERS, STATUS, alertImageKey, normalizeStatus } from '../src/coordinator.js';
import { JPEG } from './helpers/fakeCloud.js';
import { NOW_SECONDS, setup } from './helpers/setup.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const keysOf = (list) => (list ?? []).map((entry) => entry.key);

test('one device per camera, accepted by Gladys', async () => {
  const { gladys, coordinator } = setup();
  await coordinator.refresh();
  const devices = gladys.fake.discoveredDevices;
  assert.deepEqual(
    devices.map((device) => device.name),
    ['CuboAi Emma', 'CuboAi CB02BBBB'],
  );
  assert.equal(devices[0].external_id, gladys.externalIds('camera', 'CB01AAAA').device);
  assert.equal(new Set(devices.map((d) => d.external_id)).size, devices.length);
});

test('every feature carries the columns Gladys needs to create it', async () => {
  // Gladys stores these columns NOT NULL: a missing one fails when the user
  // clicks "Add" (HTTP 422). The SDK fake refuses it on publication too.
  const { gladys, coordinator } = setup();
  await coordinator.refresh();
  for (const device of gladys.fake.discoveredDevices) {
    assert.equal(device.poll_frequency, undefined, 'refreshed by the coordinator, not polled');
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name ?? feature.external_id}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min`);
      assert.ok(Number.isFinite(feature.max), `${where}: max`);
      assert.ok(feature.min <= feature.max, `${where}: min <= max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
    }
  }
});

test('the devices are published again only when the cameras change', async () => {
  const { gladys, cloud, coordinator } = setup();
  await coordinator.refresh();
  await coordinator.refresh();
  const publications = () =>
    gladys.fake.requests.filter((r) => r.path.includes('discover') && r.status < 400).length;
  assert.equal(publications(), 1);
  cloud.profiles[1].profile = '{"baby":"Louis"}';
  await coordinator.refresh();
  assert.equal(publications(), 2);
  assert.equal(gladys.fake.discoveredDevices[1].name, 'CuboAi Louis');
});

test('the states of the cameras are published', async () => {
  const { gladys, cloud, coordinator } = setup();
  cloud.addAlert({ id: 'old', ts: NOW_SECONDS - 3 * 86400 });
  cloud.addAlert({ id: 'c1', ts: NOW_SECONDS - 3600, type: 'CUBO_ALERT_CRY' });
  cloud.addAlert({
    id: 't1',
    ts: NOW_SECONDS - 600,
    type: 'CUBO_ALERT_TEMPERATURE',
    params: { setting: '20:25', temperature: '26.5' },
    image: false,
  });
  await coordinator.refresh();
  const emma = gladys.externalIds('camera', 'CB01AAAA');
  const other = gladys.externalIds('camera', 'CB02BBBB');
  const lastText = (id) =>
    gladys.fake.states.findLast((s) => s.device_feature_external_id === id)?.text;
  assert.equal(lastText(emma.feature(FEATURE.STATUS)), 'online');
  assert.equal(lastText(other.feature(FEATURE.STATUS)), 'offline');
  assert.equal(lastText(emma.feature(FEATURE.LAST_ALERT)), 'temperature');
  assert.equal(
    gladys.fake.lastState(emma.feature(FEATURE.ALERTS_24H)),
    2,
    'the 3-day-old alert is out',
  );
  assert.equal(gladys.fake.lastState(emma.feature(FEATURE.TEMPERATURE)), 26.5);
  assert.equal(gladys.fake.lastState(other.feature(FEATURE.ALERTS_24H)), 0);
});

test('unchanged states are not sent again', async () => {
  const { gladys, coordinator } = setup();
  await coordinator.refresh();
  const count = gladys.fake.states.length;
  await coordinator.refresh();
  assert.equal(gladys.fake.states.length, count);
});

test('the photo of the latest alert is pushed to the camera feature once', async () => {
  const { gladys, cloud, coordinator } = setup();
  cloud.addAlert({ id: 'c1', ts: NOW_SECONDS - 60 });
  await coordinator.refresh();
  await coordinator.refresh();
  assert.equal(gladys.fake.cameraImages.length, 1);
  const [image] = gladys.fake.cameraImages;
  assert.equal(JSON.stringify(image).includes(JPEG.toString('base64')), true);

  const emma = coordinator.findByExternalId(gladys.externalIds('camera', 'CB01AAAA').device);
  assert.equal(
    await coordinator.getCameraImage(emma.ids.device),
    `image/jpg;base64,${JPEG.toString('base64')}`,
  );
  assert.equal(coordinator.getWidgetImage(alertImageKey('c1')), JPEG.toString('base64'));
  assert.throws(() => coordinator.getWidgetImage('alert-unknown'), /Unknown image/);
});

test('a camera without an alert photo answers the image request with an error', async () => {
  const { gladys, coordinator } = setup();
  await coordinator.refresh();
  const id = gladys.externalIds('camera', 'CB02BBBB').device;
  await assert.rejects(coordinator.getCameraImage(id), /No alert photo/);
  await assert.rejects(coordinator.getCameraImage('ext:nope'), /Unknown CuboAi camera/);
});

test('the transport badge says cloud, or unreachable for an offline camera', async () => {
  const { gladys, coordinator } = setup();
  await coordinator.refresh();
  // As Gladys receives them: one entry per device.
  const byId = Object.fromEntries(
    gladys.fake.transports.map((e) => [e.device_external_id, e.transport]),
  );
  assert.equal(byId[gladys.externalIds('camera', 'CB01AAAA').device], DEVICE_TRANSPORTS.CLOUD);
  assert.equal(
    byId[gladys.externalIds('camera', 'CB02BBBB').device],
    DEVICE_TRANSPORTS.UNREACHABLE,
  );
});

test('the alerts already there at the first look fire no scene event', async () => {
  const { gladys, cloud, coordinator } = setup();
  cloud.addAlert({ id: 'night', ts: NOW_SECONDS - 7200 });
  const result = await coordinator.refresh();
  assert.equal(result.newAlerts, 0);
  assert.equal(gladys.fake.sceneEvents.length, 0);
});

test('a new alert fires alert_detected with the declared keys only', async () => {
  const { gladys, cloud, clock, coordinator } = setup();
  await coordinator.refresh();
  clock.ms += 60_000;
  cloud.addAlert({
    id: 'temp',
    ts: NOW_SECONDS + 30,
    type: 'CUBO_ALERT_TEMPERATURE',
    params: { temperature: '27' },
  });
  cloud.addAlert({ id: 'cry', ts: NOW_SECONDS + 50, type: 'CUBO_ALERT_CRY' });
  const result = await coordinator.refresh();
  assert.equal(result.newAlerts, 2);
  const events = gladys.fake.sceneEvents;
  assert.deepEqual(
    events.map((e) => [e.key, e.data.alert_type]),
    [
      [SCENE_TRIGGERS.ALERT_DETECTED, 'temperature'],
      [SCENE_TRIGGERS.ALERT_DETECTED, 'cry'],
    ],
    'oldest first',
  );
  const trigger = manifest.scene_triggers.find((t) => t.key === SCENE_TRIGGERS.ALERT_DETECTED);
  const declared = [...keysOf(trigger.fields), ...keysOf(trigger.variables)];
  for (const { data } of events) {
    for (const [key, value] of Object.entries(data)) {
      assert.ok(declared.includes(key), `data.${key} is not declared, the core would drop it`);
      assert.ok(value === null || typeof value !== 'object', `data.${key} must be a primitive`);
    }
    assert.equal(data.device, gladys.externalIds('camera', 'CB01AAAA').device);
    const options = trigger.fields.find((f) => f.key === 'alert_type').options;
    assert.ok(options.some((o) => o.value === data.alert_type));
  }
  assert.equal(events[0].data.temperature, 27);
  assert.equal(events[1].data.temperature, null);
  assert.equal(events[1].data.alert_time, new Date((NOW_SECONDS + 50) * 1000).toISOString());

  await coordinator.refresh();
  assert.equal(gladys.fake.sceneEvents.length, 2, 'an alert fires once');
});

test('a late alert with an older timestamp still fires once', async () => {
  const { gladys, cloud, coordinator } = setup();
  cloud.addAlert({ id: 'a', ts: NOW_SECONDS - 60 });
  await coordinator.refresh();
  cloud.addAlert({ id: 'late', ts: NOW_SECONDS - 120 });
  await coordinator.refresh();
  assert.deepEqual(
    gladys.fake.sceneEvents.map((e) => e.data.alert_type),
    ['cry'],
  );
});

test('a camera going offline then online fires camera_status_changed', async () => {
  const { gladys, cloud, coordinator } = setup();
  await coordinator.refresh();
  cloud.states.CB01AAAA = 'disconnect';
  await coordinator.refresh();
  cloud.states.CB01AAAA = 'online';
  await coordinator.refresh();
  const trigger = manifest.scene_triggers.find(
    (t) => t.key === SCENE_TRIGGERS.CAMERA_STATUS_CHANGED,
  );
  const statuses = trigger.fields.find((f) => f.key === 'status').options.map((o) => o.value);
  const events = gladys.fake.sceneEvents;
  assert.deepEqual(
    events.map((e) => e.data.status),
    [STATUS.OFFLINE, STATUS.ONLINE],
  );
  for (const { key, data } of events) {
    assert.equal(key, SCENE_TRIGGERS.CAMERA_STATUS_CHANGED);
    assert.ok(statuses.includes(data.status));
    assert.deepEqual(Object.keys(data).sort(), ['device', 'status']);
  }
});

test('a failed state read keeps the previous status and fires nothing', async (t) => {
  const { gladys, client, coordinator } = setup();
  await coordinator.refresh();
  t.mock.method(client, 'getCameraState', async () => {
    throw new Error('timeout');
  });
  await coordinator.refresh();
  assert.equal(gladys.fake.sceneEvents.length, 0);
  assert.equal(coordinator.list()[0].status, STATUS.ONLINE);
});

test('a burst of alerts is capped to protect the scene rate limit', async () => {
  const { gladys, cloud, coordinator } = setup();
  cloud.alertPageSize = 100;
  await coordinator.refresh();
  for (let i = 0; i < 30; i += 1) {
    cloud.addAlert({ id: `b${i}`, ts: NOW_SECONDS - 100 + i, image: false });
  }
  const result = await coordinator.refresh();
  assert.equal(result.newAlerts, 30);
  assert.equal(gladys.fake.sceneEvents.length, 20);
});

test('concurrent refreshes share one cloud read', async () => {
  const { cloud, coordinator } = setup();
  await coordinator.refresh();
  const before = cloud.calls.length;
  await Promise.all([coordinator.refresh(), coordinator.refresh()]);
  const cameraReads = cloud.calls.slice(before).filter((c) => c.url.endsWith('/user/cameras'));
  assert.equal(cameraReads.length, 1);
});

test('the cloud states are normalized', () => {
  assert.equal(normalizeStatus('online'), STATUS.ONLINE);
  assert.equal(normalizeStatus('Disconnected'), STATUS.OFFLINE);
  assert.equal(normalizeStatus('offline'), STATUS.OFFLINE);
  assert.equal(normalizeStatus(undefined), STATUS.UNKNOWN);
});
