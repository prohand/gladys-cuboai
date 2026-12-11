// -----------------------------------------------------------------------------
// Device type: CUBOAI BABY MONITOR
// One Gladys device per camera of the CuboAi account. Its external id is built
// from the camera's CuboAi `device_id` (the serial the cloud gives it), never
// from the baby's name, which the parents can change in the app.
//
// What the cloud tells about a camera, and how it is published:
//   - status       : cloud state ('online', 'offline'...)       text
//   - last_alert   : type of the latest alert ('cry', 'cough'...) text
//   - alerts_24h   : number of alerts over the last 24 hours    counter
//   - temperature  : room temperature reported by the latest
//                    temperature alert                          °C
//   - image        : photo of the latest alert                  camera image
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';

export const DEVICE_TYPE = 'camera';

// Feature keys: part of the external ids, so they are forever.
export const FEATURE = {
  STATUS: 'status',
  LAST_ALERT: 'last_alert',
  ALERTS_24H: 'alerts_24h',
  TEMPERATURE: 'temperature',
  IMAGE: 'image',
};

/** The external ids of one camera. */
export function cameraIds(gladys, deviceId) {
  return gladys.externalIds(DEVICE_TYPE, deviceId);
}

/** The name shown in Gladys: the baby's name when the app has one. */
export function cameraName(camera) {
  return camera.name ? `CuboAi ${camera.name}` : `CuboAi ${camera.deviceId}`;
}

/** The discovery payload of one camera. */
export function buildDevice(gladys, camera) {
  const ids = cameraIds(gladys, camera.deviceId);
  return {
    name: cameraName(camera),
    external_id: ids.device,
    model: 'CuboAi',
    features: [
      {
        name: 'Status',
        external_id: ids.feature(FEATURE.STATUS),
        category: DEVICE_FEATURE_CATEGORIES.TEXT,
        type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
        min: 0,
        max: 0,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
      {
        name: 'Last alert',
        external_id: ids.feature(FEATURE.LAST_ALERT),
        category: DEVICE_FEATURE_CATEGORIES.TEXT,
        type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
        min: 0,
        max: 0,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
      {
        name: 'Alerts (24 h)',
        external_id: ids.feature(FEATURE.ALERTS_24H),
        category: DEVICE_FEATURE_CATEGORIES.COUNTER_SENSOR,
        type: DEVICE_FEATURE_TYPES.SENSOR.INTEGER,
        min: 0,
        max: 1000,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
      {
        name: 'Temperature (last alert)',
        external_id: ids.feature(FEATURE.TEMPERATURE),
        category: DEVICE_FEATURE_CATEGORIES.TEMPERATURE_SENSOR,
        type: DEVICE_FEATURE_TYPES.SENSOR.DECIMAL,
        unit: DEVICE_FEATURE_UNITS.CELSIUS,
        min: -20,
        max: 60,
        read_only: true,
        has_feedback: false,
        keep_history: true,
      },
      {
        name: 'Last alert photo',
        external_id: ids.feature(FEATURE.IMAGE),
        category: DEVICE_FEATURE_CATEGORIES.CAMERA,
        type: DEVICE_FEATURE_TYPES.CAMERA.IMAGE,
        // No range for an image, but Gladys still requires min and max.
        min: 0,
        max: 0,
        read_only: true,
        has_feedback: false,
        keep_history: false,
      },
    ],
  };
}
