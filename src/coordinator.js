// -----------------------------------------------------------------------------
// Coordinator: one refresh reads the whole account from the CuboAi cloud
// (cameras, their state, the last 24 hours of alerts, the subscriptions) and
// turns it into Gladys devices, states, camera images and scene events.
//
// One cloud read serves every camera (the alert timeline is account-wide), so
// the refresh is driven by one timer (see src/app.js) rather than by the
// per-device polls of Gladys.
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';
import { createLogger, DEVICE_TRANSPORTS } from '@gladysassistant/integration-sdk';
import { normalizeAlert } from './alerts.js';
import { FEATURE, buildDevice, cameraIds, cameraName } from './devices/babyMonitor.js';

const logger = createLogger({ name: 'coordinator' });

export const STATUS = { ONLINE: 'online', OFFLINE: 'offline', UNKNOWN: 'unknown' };

// Scene trigger keys, as declared in the manifest `scene_triggers`: forever.
export const SCENE_TRIGGERS = {
  ALERT_DETECTED: 'alert_detected',
  CAMERA_STATUS_CHANGED: 'camera_status_changed',
};

const DAY_SECONDS = 24 * 60 * 60;

// A burst of alerts (the integration was offline, the cloud delivered late)
// must not flood the scenes: 300 events/minute per integration at most.
const MAX_EVENTS_PER_REFRESH = 20;

// Limits of the SDK image channels.
const MAX_CAMERA_IMAGE_LENGTH = 150 * 1024;
const MAX_WIDGET_IMAGE_BYTES = 300 * 1024;

// An unchanged value is re-sent every 30 minutes, so it stays recently dated.
const STATE_HEARTBEAT_MS = 30 * 60 * 1000;

/** Normalize the cloud state of a camera. */
export function normalizeStatus(raw) {
  const value = String(raw ?? '').toLowerCase();
  if (value === 'online' || value === 'connected') {
    return STATUS.ONLINE;
  }
  if (['offline', 'disconnect', 'disconnected'].includes(value)) {
    return STATUS.OFFLINE;
  }
  return STATUS.UNKNOWN;
}

/** Widget image key of an alert photo (changes with the photo). */
export function alertImageKey(alertId) {
  return `alert-${createHash('sha1').update(String(alertId)).digest('hex').slice(0, 16)}`;
}

export class Coordinator {
  constructor({ gladys, client, now = () => Date.now() }) {
    this.gladys = gladys;
    this.client = client;
    this.now = now;
    this.cameras = new Map();
    this.publishedSignature = null;
    this.lastRefresh = null;
    this.running = null;
  }

  /** Forget everything (the account changed). */
  reset() {
    this.cameras.clear();
    this.publishedSignature = null;
    this.lastRefresh = null;
  }

  /** The cameras, in the order of the account. */
  list() {
    return [...this.cameras.values()];
  }

  /** The camera behind a Gladys device external id. */
  findByExternalId(externalId) {
    return this.list().find((camera) => camera.ids.device === externalId);
  }

  /** The discovery payload of every known camera. */
  buildDevices() {
    return this.list().map((camera) => buildDevice(this.gladys, camera));
  }

  /** Refresh from the cloud; concurrent calls share the running refresh. */
  refresh() {
    if (!this.running) {
      this.running = this.doRefresh().finally(() => {
        this.running = null;
      });
    }
    return this.running;
  }

  async doRefresh() {
    const nowSeconds = Math.floor(this.now() / 1000);
    const cameras = await this.client.getCameras();
    const states = await Promise.all(
      cameras.map((camera) =>
        this.client.getCameraState(camera.deviceId).catch((err) => {
          logger.warn(`State of camera ${camera.deviceId} unavailable: ${err.message}`);
          return null;
        }),
      ),
    );
    const alerts = (await this.client.getAlerts(nowSeconds - DAY_SECONDS))
      .map(normalizeAlert)
      .filter((alert) => alert && alert.ts > nowSeconds - DAY_SECONDS);
    let subscriptions = null;
    try {
      subscriptions = await this.client.getSubscriptions();
    } catch (err) {
      logger.warn(`Subscriptions unavailable: ${err.message}`);
    }

    // 1. Devices: re-published when a camera appears, leaves or is renamed.
    const signature = JSON.stringify(cameras.map((c) => [c.deviceId, c.name]));
    if (signature !== this.publishedSignature) {
      await this.gladys.publishDiscoveredDevices(cameras.map((c) => buildDevice(this.gladys, c)));
      this.publishedSignature = signature;
    }

    // 2. Per camera: what changed since the previous refresh.
    const events = [];
    const deviceStates = [];
    const next = new Map();
    cameras.forEach((info, index) => {
      const previous = this.cameras.get(info.deviceId);
      const ids = cameraIds(this.gladys, info.deviceId);
      const cameraAlerts = alerts
        .filter((alert) => alert.deviceId === info.deviceId)
        .sort((a, b) => b.ts - a.ts);
      const rawStatus = states[index];
      const status =
        rawStatus === null ? (previous?.status ?? STATUS.UNKNOWN) : normalizeStatus(rawStatus);
      const latestTemperature = cameraAlerts.find((alert) => alert.temperature !== null);
      const subscription = subscriptions
        ? (subscriptions.find((sub) => String(sub?.device_id) === info.deviceId) ?? null)
        : (previous?.subscription ?? null);

      const camera = {
        deviceId: info.deviceId,
        name: info.name,
        displayName: cameraName(info),
        ids,
        status,
        alerts: cameraAlerts,
        lastAlert: cameraAlerts[0] ?? previous?.lastAlert ?? null,
        temperature: latestTemperature?.temperature ?? previous?.temperature ?? null,
        subscription: subscription
          ? {
              service: subscription.service_id ?? null,
              status: subscription.status ?? null,
              endDate: subscription.service_end_date ?? null,
            }
          : null,
        seenAlertIds: new Set(cameraAlerts.map((alert) => alert.id)),
        image: previous?.image ?? null,
      };
      next.set(info.deviceId, camera);

      // Scene events: only for what happened AFTER the first look at the
      // camera, so a restart never replays the alerts of the night.
      if (previous) {
        const fresh = cameraAlerts
          .filter((alert) => !previous.seenAlertIds.has(alert.id))
          .sort((a, b) => a.ts - b.ts);
        for (const alert of fresh) {
          events.push([
            SCENE_TRIGGERS.ALERT_DETECTED,
            {
              device: ids.device,
              alert_type: alert.type,
              raw_type: alert.rawType,
              temperature: alert.temperature,
              alert_time: new Date(alert.ts * 1000).toISOString(),
            },
          ]);
        }
        if (
          previous.status !== status &&
          previous.status !== STATUS.UNKNOWN &&
          status !== STATUS.UNKNOWN
        ) {
          events.push([SCENE_TRIGGERS.CAMERA_STATUS_CHANGED, { device: ids.device, status }]);
        }
      }

      deviceStates.push(
        { device_feature_external_id: ids.feature(FEATURE.STATUS), text: status },
        { device_feature_external_id: ids.feature(FEATURE.ALERTS_24H), state: cameraAlerts.length },
      );
      if (camera.lastAlert) {
        deviceStates.push({
          device_feature_external_id: ids.feature(FEATURE.LAST_ALERT),
          text: camera.lastAlert.type,
        });
      }
      if (camera.temperature !== null) {
        deviceStates.push({
          device_feature_external_id: ids.feature(FEATURE.TEMPERATURE),
          state: camera.temperature,
        });
      }
    });
    this.cameras = next;

    await this.gladys.publishChangedStates(deviceStates, { heartbeat: STATE_HEARTBEAT_MS });

    // 3. The photo of the latest alert, pushed to the camera feature.
    for (const camera of this.list()) {
      await this.updateImage(camera);
    }

    // 4. Scene events, once the states they relate to are published.
    const newAlerts = events.filter(([key]) => key === SCENE_TRIGGERS.ALERT_DETECTED).length;
    if (events.length > MAX_EVENTS_PER_REFRESH) {
      logger.warn(`${events.length} events at once, only the last ${MAX_EVENTS_PER_REFRESH} sent`);
    }
    for (const [key, data] of events.slice(-MAX_EVENTS_PER_REFRESH)) {
      try {
        await this.gladys.publishSceneEvent(key, data);
      } catch (err) {
        logger.error(`Scene event ${key} refused`, err);
      }
    }

    // 5. The transport badge: every camera is reached through the cloud.
    if (this.cameras.size > 0) {
      await this.gladys.publishTransports(
        this.list().map((camera) => ({
          external_id: camera.ids.device,
          transport:
            camera.status === STATUS.OFFLINE
              ? DEVICE_TRANSPORTS.UNREACHABLE
              : DEVICE_TRANSPORTS.CLOUD,
        })),
      );
    }

    this.lastRefresh = this.now();
    return {
      cameras: this.cameras.size,
      onlineCameras: this.list().filter((camera) => camera.status === STATUS.ONLINE).length,
      newAlerts,
      events: events.length,
    };
  }

  /** Download the photo of the latest alert when it changed, and push it. */
  async updateImage(camera) {
    const alert = camera.alerts.find((a) => a.image);
    if (!alert || camera.image?.alertId === alert.id) {
      return;
    }
    let buffer;
    try {
      buffer = await this.client.downloadImage(alert.image);
    } catch (err) {
      logger.warn(`Photo of alert ${alert.id} unavailable: ${err.message}`);
      return;
    }
    camera.image = { alertId: alert.id, key: alertImageKey(alert.id), buffer };
    const dataUrl = `image/jpg;base64,${buffer.toString('base64')}`;
    if (dataUrl.length > MAX_CAMERA_IMAGE_LENGTH) {
      logger.warn(`Photo of alert ${alert.id} too large for the camera channel`);
      return;
    }
    try {
      await this.gladys.publishCameraImage(camera.ids.device, dataUrl);
    } catch (err) {
      logger.error('publishCameraImage failed', err);
    }
  }

  /** `onGetImage`: the photo of the latest alert of a camera. */
  async getCameraImage(externalId) {
    const camera = this.findByExternalId(externalId);
    if (!camera) {
      throw new Error(`Unknown CuboAi camera ${externalId}`);
    }
    if (!camera.image) {
      await this.updateImage(camera);
    }
    if (!camera.image) {
      throw new Error('No alert photo in the last 24 hours');
    }
    const dataUrl = `image/jpg;base64,${camera.image.buffer.toString('base64')}`;
    if (dataUrl.length > MAX_CAMERA_IMAGE_LENGTH) {
      throw new Error('The alert photo exceeds 150 KB');
    }
    return dataUrl;
  }

  /** `onWidgetGetImage`: the raw base64 of an alert photo, by key. */
  getWidgetImage(key) {
    const camera = this.list().find((c) => c.image?.key === key);
    if (!camera) {
      throw new Error(`Unknown image ${key}`);
    }
    if (camera.image.buffer.length > MAX_WIDGET_IMAGE_BYTES) {
      throw new Error('The alert photo exceeds 300 KB');
    }
    return camera.image.buffer.toString('base64');
  }
}
