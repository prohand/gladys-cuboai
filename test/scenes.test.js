import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { normalizeConfig } from '../src/config.js';
import { NOW_SECONDS, setup } from './helpers/setup.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const config = normalizeConfig();
const declaredOutputs = (key) =>
  manifest.scene_actions.find((action) => action.key === key).outputs.map((o) => o.key);

function assertDeclared(key, outputs) {
  for (const [name, value] of Object.entries(outputs)) {
    assert.ok(declaredOutputs(key).includes(name), `output "${name}" is not declared`);
    assert.ok(['string', 'number', 'boolean'].includes(typeof value), `${name} is a scalar`);
  }
}

test('refresh reads the cloud and returns the declared outputs', async () => {
  const ctx = setup();
  await ctx.coordinator.refresh();
  ctx.cloud.addAlert({ id: 'new', ts: NOW_SECONDS + 10 });
  const outputs = await SCENE_ACTIONS.refresh(ctx.gladys, { fields: {}, config, ...ctx });
  assert.deepEqual(outputs, { new_alerts: 1, online_cameras: 1 });
  assertDeclared('refresh', outputs);
});

test('get_last_alert returns the latest alert of the chosen camera', async () => {
  const ctx = setup();
  ctx.cloud.addAlert({
    id: 't',
    ts: NOW_SECONDS - 300,
    type: 'CUBO_ALERT_TEMPERATURE',
    params: { temperature: '18.5' },
  });
  await ctx.coordinator.refresh();
  const device = ctx.gladys.externalIds('camera', 'CB01AAAA').device;
  const outputs = await SCENE_ACTIONS.get_last_alert(ctx.gladys, {
    fields: { device },
    config,
    ...ctx,
  });
  assert.deepEqual(outputs, {
    has_alert: true,
    alert_type: 'temperature',
    raw_type: 'CUBO_ALERT_TEMPERATURE',
    minutes_ago: 5,
    temperature: 18.5,
  });
  assertDeclared('get_last_alert', outputs);
});

test('get_last_alert says so when the camera had no alert', async () => {
  const ctx = setup();
  await ctx.coordinator.refresh();
  const device = ctx.gladys.externalIds('camera', 'CB02BBBB').device;
  const outputs = await SCENE_ACTIONS.get_last_alert(ctx.gladys, {
    fields: { device },
    config,
    ...ctx,
  });
  assert.equal(outputs.has_alert, false);
  assertDeclared('get_last_alert', outputs);
});

test('get_last_alert fails on an unknown device', async () => {
  const ctx = setup();
  await assert.rejects(
    SCENE_ACTIONS.get_last_alert(ctx.gladys, { fields: { device: 'ext:x' }, config, ...ctx }),
    /Unknown CuboAi camera/,
  );
});
