// -----------------------------------------------------------------------------
// Wiring of the SDK handlers to the CuboAi coordinator.
//
// `createApp(gladys, { client })` registers every handler on the SDK client it
// is given — the real `GladysIntegration` in index.js, the SDK's fake Gladys
// in the tests — so the whole integration is tested without a network.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './config.js';
import { Coordinator } from './coordinator.js';
import { CuboAiAuthError } from './cuboai/client.js';
import { CONNECTION_MESSAGES, translate } from './messages.js';
import { SCENE_ACTIONS } from './scenes.js';
import { WIDGETS, refreshWidgets } from './widgets.js';

const logger = createLogger({ name: 'cuboai' });

/** The message shown for a failed refresh, and a stable key for it. */
function describeError(err) {
  if (err instanceof CuboAiAuthError) {
    return { key: err.code, message: CONNECTION_MESSAGES[err.code] };
  }
  return { key: 'unreachable', message: CONNECTION_MESSAGES.unreachable };
}

/**
 * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
 * @param {object} options
 * @param {import('./cuboai/client.js').CuboAiClient} options.client
 * @param {() => number} [options.now]
 */
export function createApp(gladys, { client, now = () => Date.now() }) {
  let config = normalizeConfig();
  const coordinator = new Coordinator({ gladys, client, now });
  let timer = null;
  let active = false;
  // Last connection status sent, to send only the changes.
  let lastStatusKey = null;

  function applyConfig(raw) {
    const previousEmail = config.email.toLowerCase();
    config = normalizeConfig(raw);
    if (config.email.toLowerCase() !== previousEmail) {
      coordinator.reset();
    }
    client.setCredentials({
      email: config.email,
      password: config.password,
      mfaCode: config.mfa_code,
    });
  }

  async function setStatus(key, connected, message) {
    if (key === lastStatusKey) {
      return;
    }
    lastStatusKey = key;
    await gladys.setConnectionStatus(connected, message).catch((err) => {
      lastStatusKey = null;
      logger.error('setConnectionStatus failed', err);
    });
  }

  /**
   * One refresh, its outcome reflected in the connection status. Resolves the
   * refresh result, or `{ error }` — the timer must keep running.
   */
  async function refresh() {
    try {
      const result = await coordinator.refresh();
      await setStatus('ok', true);
      if (result.events > 0) {
        refreshWidgets(gladys);
      }
      return result;
    } catch (err) {
      const { key, message } = describeError(err);
      // The message of a CuboAiAuthError or an HTTP error carries no secret.
      logger.warn(`CuboAi refresh failed: ${err.message}`);
      await setStatus(key, false, message);
      return { error: err, key, message };
    }
  }

  function stopTimer() {
    active = false;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  // Refresh every `poll_frequency` seconds while connected to Gladys. A
  // refresh still running at the disconnection does not re-arm the timer.
  function schedule() {
    stopTimer();
    active = true;
    timer = setTimeout(async () => {
      timer = null;
      await refresh();
      if (active && !timer) {
        schedule();
      }
    }, config.poll_frequency * 1000);
    // The WebSocket keeps the process alive: the timer must not.
    timer.unref?.();
  }

  // --- Discovery ---------------------------------------------------------------
  gladys.onScanRequest(async () => {
    if (coordinator.list().length === 0) {
      await refresh();
    }
    await gladys.publishDiscoveredDevices(coordinator.buildDevices());
  });

  // --- Camera image: the photo of the latest alert -----------------------------
  gladys.onGetImage((device) => coordinator.getCameraImage(device.external_id));

  // --- Manifest action: test the connection ------------------------------------
  gladys.onAction('test_connection', async () => {
    const result = await refresh();
    if (result.error) {
      return result.message;
    }
    return translate(
      (lang) =>
        ({
          en: `Connected: ${result.cameras} camera(s), ${result.onlineCameras} online.`,
          fr: `Connecté : ${result.cameras} caméra(s), ${result.onlineCameras} en ligne.`,
          de: `Verbunden: ${result.cameras} Kamera(s), ${result.onlineCameras} online.`,
          es: `Conectado: ${result.cameras} cámara(s), ${result.onlineCameras} en línea.`,
        })[lang],
    );
  });

  // --- Scene actions -----------------------------------------------------------
  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(key, (fields) => handler(gladys, { fields, config, coordinator, now }));
  }

  // --- Dashboard widgets -------------------------------------------------------
  for (const [key, widget] of Object.entries(WIDGETS)) {
    gladys.onWidgetGet(key, (request) =>
      widget.get(gladys, { ...request, config, coordinator, now }),
    );
    gladys.onWidgetAction(key, (actionKey, params, { settings } = {}) =>
      widget.action(gladys, { actionKey, params, settings, config, coordinator, now }),
    );
  }
  gladys.onWidgetGetImage(async (imageKey) => coordinator.getWidgetImage(imageKey));

  // --- Configuration updated by the user ---------------------------------------
  gladys.onConfigUpdated(async (newConfig) => {
    logger.info('Configuration updated');
    applyConfig(newConfig);
    await refresh();
    schedule();
    refreshWidgets(gladys);
  });

  // --- Connection lifecycle ----------------------------------------------------
  gladys.on('connected', async () => {
    try {
      applyConfig(await gladys.getConfig());
      // The status may have changed while disconnected: send it again.
      lastStatusKey = null;
      await refresh();
      schedule();
      refreshWidgets(gladys);
    } catch (err) {
      logger.error('Post-connection initialization failed', err);
    }
  });

  gladys.on('disconnected', stopTimer);

  return {
    coordinator,
    refresh,
    stop: stopTimer,
    get config() {
      return config;
    },
  };
}
