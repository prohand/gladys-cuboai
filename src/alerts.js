// -----------------------------------------------------------------------------
// CuboAi alerts: normalization and classification.
//
// The timeline returns raw types such as `CUBO_ALERT_CRY`, `CUBO_ALERT_COUGH`
// or `CUBO_ALERT_TEMPERATURE` (the three seen by the Home Assistant
// integration). The integration maps them to stable keys — used as scene
// trigger filter values, so they are forever — and keeps the raw type for the
// scenes that need an alert this list does not know.
// -----------------------------------------------------------------------------

import { parseJsonField } from './cuboai/client.js';

export const ALERT_TYPES = {
  CRY: 'cry',
  COUGH: 'cough',
  TEMPERATURE: 'temperature',
  COVERED_FACE: 'covered_face',
  ROLLOVER: 'rollover',
  DANGER_ZONE: 'danger_zone',
  OTHER: 'other',
};

// Matched against the raw type, in this order. Cry, cough and temperature are
// confirmed; the others are recognized by name and fall back to OTHER.
const MATCHERS = [
  [/CRY/, ALERT_TYPES.CRY],
  [/COUGH/, ALERT_TYPES.COUGH],
  [/TEMP/, ALERT_TYPES.TEMPERATURE],
  [/COVER|FACE/, ALERT_TYPES.COVERED_FACE],
  [/ROLL/, ALERT_TYPES.ROLLOVER],
  [/ZONE|DANGER/, ALERT_TYPES.DANGER_ZONE],
];

export const ALERT_LABELS = {
  [ALERT_TYPES.CRY]: { en: 'Crying', fr: 'Pleurs', de: 'Weinen', es: 'Llanto' },
  [ALERT_TYPES.COUGH]: { en: 'Cough', fr: 'Toux', de: 'Husten', es: 'Tos' },
  [ALERT_TYPES.TEMPERATURE]: {
    en: 'Temperature',
    fr: 'Température',
    de: 'Temperatur',
    es: 'Temperatura',
  },
  [ALERT_TYPES.COVERED_FACE]: {
    en: 'Covered face',
    fr: 'Visage couvert',
    de: 'Gesicht bedeckt',
    es: 'Cara cubierta',
  },
  [ALERT_TYPES.ROLLOVER]: { en: 'Rollover', fr: 'Retournement', de: 'Umdrehen', es: 'Volteo' },
  [ALERT_TYPES.DANGER_ZONE]: {
    en: 'Danger zone',
    fr: 'Zone de danger',
    de: 'Gefahrenzone',
    es: 'Zona de peligro',
  },
  [ALERT_TYPES.OTHER]: { en: 'Alert', fr: 'Alerte', de: 'Alarm', es: 'Alerta' },
};

/** Stable key of a raw CuboAi alert type. */
export function classifyAlert(rawType) {
  const upper = String(rawType ?? '').toUpperCase();
  for (const [pattern, type] of MATCHERS) {
    if (pattern.test(upper)) {
      return type;
    }
  }
  return ALERT_TYPES.OTHER;
}

function toNumber(value) {
  const number = Number.parseFloat(value);
  return Number.isFinite(number) ? number : null;
}

/**
 * Normalize a raw timeline alert.
 * @returns {{ id: string, deviceId: string, rawType: string, type: string,
 *   ts: number, image: string|null, temperature: number|null }|null}
 */
export function normalizeAlert(raw) {
  if (!raw || raw.id === undefined || raw.id === null || !raw.device_id) {
    return null;
  }
  let ts = Number(raw.ts);
  if (!Number.isFinite(ts) || ts <= 0) {
    ts = Date.parse(raw.created) / 1000;
  }
  if (!Number.isFinite(ts)) {
    return null;
  }
  const params = parseJsonField(raw.params);
  const rawType = String(raw.type ?? '');
  return {
    id: String(raw.id),
    deviceId: String(raw.device_id),
    rawType,
    type: classifyAlert(rawType),
    ts: Math.floor(ts),
    image: typeof raw.image === 'string' && raw.image.startsWith('https://') ? raw.image : null,
    temperature: toNumber(params.temperature),
  };
}
