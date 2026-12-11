// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`), registered by src/app.js with
// `gladys.onSceneAction(key, ...)`. Each handler receives the RESOLVED fields
// and returns the declared `outputs` (scalars only).
//
// The scene TRIGGERS (`alert_detected`, `camera_status_changed`) are fired by
// the coordinator when a refresh sees something new (src/coordinator.js).
// No action here fires an event: a scene bound to it would loop.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'scenes' });

export const SCENE_ACTIONS = {
  // Read the CuboAi cloud now, without waiting for the next refresh. New
  // alerts found by this read fire their `alert_detected` trigger as usual:
  // they are cloud events, not a consequence of the action.
  async refresh(gladys, { coordinator }) {
    logger.info('Scene action refresh');
    const result = await coordinator.refresh();
    return { new_alerts: result.newAlerts, online_cameras: result.onlineCameras };
  },

  // The latest alert of one camera, for a scene that checks "was it crying in
  // the last 5 minutes?" before acting.
  async get_last_alert(gladys, { fields, coordinator, now }) {
    const camera = coordinator.findByExternalId(fields.device);
    if (!camera) {
      throw new Error(`Unknown CuboAi camera ${fields.device}`);
    }
    const alert = camera.lastAlert;
    if (!alert) {
      return { has_alert: false, alert_type: '', raw_type: '', minutes_ago: -1 };
    }
    const outputs = {
      has_alert: true,
      alert_type: alert.type,
      raw_type: alert.rawType,
      minutes_ago: Math.max(0, Math.floor((now() / 1000 - alert.ts) / 60)),
    };
    // Outputs are scalars: the temperature only exists on temperature alerts.
    if (alert.temperature !== null) {
      outputs.temperature = alert.temperature;
    }
    return outputs;
  },
};
