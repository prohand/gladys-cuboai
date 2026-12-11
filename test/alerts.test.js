import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALERT_LABELS, ALERT_TYPES, classifyAlert, normalizeAlert } from '../src/alerts.js';

test('the CuboAi alert types map to stable keys', () => {
  assert.equal(classifyAlert('CUBO_ALERT_CRY'), ALERT_TYPES.CRY);
  assert.equal(classifyAlert('CUBO_ALERT_COUGH'), ALERT_TYPES.COUGH);
  assert.equal(classifyAlert('CUBO_ALERT_TEMPERATURE'), ALERT_TYPES.TEMPERATURE);
  assert.equal(classifyAlert('CUBO_ALERT_FACE_COVERED'), ALERT_TYPES.COVERED_FACE);
  assert.equal(classifyAlert('CUBO_ALERT_ROLLOVER'), ALERT_TYPES.ROLLOVER);
  assert.equal(classifyAlert('CUBO_ALERT_DANGER_ZONE'), ALERT_TYPES.DANGER_ZONE);
  assert.equal(classifyAlert('CUBO_ALERT_CAREGIVER'), ALERT_TYPES.OTHER);
  assert.equal(classifyAlert(undefined), ALERT_TYPES.OTHER);
});

test('every alert type has a label in the four languages', () => {
  for (const type of Object.values(ALERT_TYPES)) {
    for (const lang of ['en', 'fr', 'de', 'es']) {
      assert.ok(ALERT_LABELS[type]?.[lang], `${type}.${lang}`);
    }
  }
});

test('a temperature alert carries its temperature', () => {
  const alert = normalizeAlert({
    id: 'CB01-1767381087-7ff',
    device_id: 'CB01',
    type: 'CUBO_ALERT_TEMPERATURE',
    ts: 1767381087,
    image: 'https://eu-storage.getcubo.com/file/alert/env_thumb.jpeg',
    params: '{"setting": "20.000000:25.000000", "temperature": "19"}',
  });
  assert.deepEqual(alert, {
    id: 'CB01-1767381087-7ff',
    deviceId: 'CB01',
    rawType: 'CUBO_ALERT_TEMPERATURE',
    type: ALERT_TYPES.TEMPERATURE,
    ts: 1767381087,
    image: 'https://eu-storage.getcubo.com/file/alert/env_thumb.jpeg',
    temperature: 19,
  });
});

test('a malformed alert is dropped, a missing ts falls back to the creation date', () => {
  assert.equal(normalizeAlert(null), null);
  assert.equal(normalizeAlert({ id: 'x' }), null);
  assert.equal(normalizeAlert({ id: 'x', device_id: 'd', ts: 'nope' }), null);
  const alert = normalizeAlert({
    id: 'x',
    device_id: 'd',
    created: '2026-01-02T19:11:33.000Z',
    params: 'not json',
    image: 'http://insecure',
  });
  assert.equal(alert.ts, 1767381093);
  assert.equal(alert.temperature, null);
  assert.equal(alert.image, null, 'only https photos are kept');
});
