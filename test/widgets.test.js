import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent, validateWidgetImage } from '@gladysassistant/integration-sdk';
import { BABY_MONITOR_WIDGET, WIDGETS, WIDGET_ACTIONS, refreshWidgets } from '../src/widgets.js';
import { normalizeConfig } from '../src/config.js';
import { alertImageKey } from '../src/coordinator.js';
import { NOW_SECONDS, setup } from './helpers/setup.js';

const config = normalizeConfig();
const widget = WIDGETS[BABY_MONITOR_WIDGET];

const getContent = (ctx, settings = {}) =>
  widget.get(ctx.gladys, { settings, language: 'fr', units: 'metric', config, ...ctx });

test('without a camera, the widget explains what to do', async () => {
  const ctx = setup();
  const content = await getContent(ctx);
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(content.components.length, 1);
  assert.match(content.components[0].text.fr, /Aucune caméra/);
});

test('the content of a camera with alerts is rendered exactly as sent', async () => {
  const ctx = setup();
  ctx.cloud.addAlert({
    id: 'temp',
    ts: NOW_SECONDS - 7200,
    type: 'CUBO_ALERT_TEMPERATURE',
    params: { temperature: '26' },
  });
  ctx.cloud.addAlert({ id: 'cry', ts: NOW_SECONDS - 600 });
  await ctx.coordinator.refresh();
  const content = await getContent(ctx);
  assert.deepEqual(validateWidgetContent(content), []);

  const types = content.components.map((c) => c.type);
  assert.deepEqual(types, ['text', 'value', 'value', 'image', 'status', 'button']);
  const image = content.components.find((c) => c.type === 'image');
  assert.equal(image.key, alertImageKey('cry'));
  const [camera, lastAlert, subscription] = content.components.find(
    (c) => c.type === 'status',
  ).items;
  assert.equal(camera.value.fr, 'En ligne');
  assert.equal(lastAlert.value.fr, 'Pleurs · il y a 10 min');
  assert.equal(lastAlert.color, 'warning');
  assert.equal(subscription.value, 'Premium (active)');
});

test('the live tiles reference features the integration publishes', async () => {
  const ctx = setup();
  ctx.cloud.addAlert({ id: 't', ts: NOW_SECONDS - 60, params: { temperature: '20' } });
  await ctx.coordinator.refresh();
  const featureIds = new Set(
    ctx.gladys.fake.discoveredDevices.flatMap((d) => d.features.map((f) => f.external_id)),
  );
  const tiles = (await getContent(ctx)).components.filter((c) => c.device_feature);
  assert.ok(tiles.length > 0);
  for (const tile of tiles) {
    assert.ok(featureIds.has(tile.device_feature), `unknown feature ${tile.device_feature}`);
  }
});

test('the widget shows the camera chosen in its settings', async () => {
  const ctx = setup();
  await ctx.coordinator.refresh();
  const device = ctx.gladys.externalIds('camera', 'CB02BBBB').device;
  const content = await getContent(ctx, { device });
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(content.components[0].text, 'CuboAi CB02BBBB');
  const status = content.components.find((c) => c.type === 'status');
  assert.equal(status.items[0].color, 'danger', 'offline');
  assert.equal(status.items[1].value.en, 'None in 24 h');
});

test('the alert photo is a valid widget image', async () => {
  const ctx = setup();
  ctx.cloud.addAlert({ id: 'cry', ts: NOW_SECONDS - 60 });
  await ctx.coordinator.refresh();
  const image = ctx.coordinator.getWidgetImage(alertImageKey('cry'));
  assert.deepEqual(validateWidgetImage(image), []);
});

test('the refresh button refreshes and answers a short toast in every language', async () => {
  const ctx = setup();
  await ctx.coordinator.refresh();
  ctx.cloud.addAlert({ id: 'new', ts: NOW_SECONDS + 1 });
  const buttons = (await getContent(ctx)).components.filter((c) => c.type === 'button');
  assert.equal(buttons[0].action.key, WIDGET_ACTIONS.REFRESH);
  const toast = await widget.action(ctx.gladys, {
    actionKey: WIDGET_ACTIONS.REFRESH,
    params: {},
    config,
    ...ctx,
  });
  for (const lang of ['en', 'fr', 'de', 'es']) {
    assert.ok(toast[lang].length <= 200);
    assert.match(toast[lang], /1/);
  }
  assert.equal(ctx.gladys.fake.sceneEvents.length, 1, 'the new alert fired its trigger');
});

test('an unknown widget action fails, so the user sees the error', async () => {
  const ctx = setup();
  await assert.rejects(
    widget.action(ctx.gladys, { actionKey: 'unknown', params: {}, config, ...ctx }),
    /Unknown widget action/,
  );
});

test('refreshWidgets nudges every widget', () => {
  const ctx = setup();
  refreshWidgets(ctx.gladys);
  assert.deepEqual(ctx.gladys.fake.widgetRefreshes, Object.keys(WIDGETS));
});
