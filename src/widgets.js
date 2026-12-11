// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`): the essentials of one baby monitor —
// its connection, the latest alert with its photo, the alerts of the day —
// and a refresh button. Registered by src/app.js with `gladys.onWidgetGet`,
// `gladys.onWidgetAction` and `gladys.onWidgetGetImage`.
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { ALERT_LABELS, ALERT_TYPES } from './alerts.js';
import { FEATURE } from './devices/babyMonitor.js';
import { STATUS } from './coordinator.js';
import { translate, timeAgo } from './messages.js';

const logger = createLogger({ name: 'widgets' });

// Widget key, as declared in the manifest `widgets` field: forever.
export const BABY_MONITOR_WIDGET = 'baby_monitor';

// Keys of the `button` actions the content declares.
export const WIDGET_ACTIONS = { REFRESH: 'refresh' };

// An alert younger than this is shown in the warning color.
const RECENT_ALERT_SECONDS = 60 * 60;

const STATUS_DISPLAY = {
  [STATUS.ONLINE]: {
    value: { en: 'Online', fr: 'En ligne', de: 'Online', es: 'En línea' },
    color: WIDGET_COLORS.SUCCESS,
  },
  [STATUS.OFFLINE]: {
    value: { en: 'Offline', fr: 'Hors ligne', de: 'Offline', es: 'Desconectada' },
    color: WIDGET_COLORS.DANGER,
  },
  [STATUS.UNKNOWN]: {
    value: { en: 'Unknown', fr: 'Inconnu', de: 'Unbekannt', es: 'Desconocido' },
    color: WIDGET_COLORS.NEUTRAL,
  },
};

const TEXTS = {
  noCamera: {
    en: 'No CuboAi camera yet: sign in from the integration configuration.',
    fr: 'Aucune caméra CuboAi pour l’instant : connectez-vous depuis la configuration de l’intégration.',
    de: 'Noch keine CuboAi-Kamera: Melden Sie sich in der Konfiguration der Integration an.',
    es: 'Aún no hay cámaras CuboAi: inicie sesión en la configuración de la integración.',
  },
  camera: { en: 'Camera', fr: 'Caméra', de: 'Kamera', es: 'Cámara' },
  lastAlert: { en: 'Last alert', fr: 'Dernière alerte', de: 'Letzter Alarm', es: 'Última alerta' },
  noAlert: {
    en: 'None in 24 h',
    fr: 'Aucune en 24 h',
    de: 'Keiner in 24 Std.',
    es: 'Ninguna en 24 h',
  },
  alerts24h: {
    en: 'Alerts (24 h)',
    fr: 'Alertes (24 h)',
    de: 'Alarme (24 Std.)',
    es: 'Alertas (24 h)',
  },
  temperature: { en: 'Temperature', fr: 'Température', de: 'Temperatur', es: 'Temperatura' },
  subscription: { en: 'Subscription', fr: 'Abonnement', de: 'Abonnement', es: 'Suscripción' },
  updated: { en: 'Updated', fr: 'Mis à jour', de: 'Aktualisiert', es: 'Actualizado' },
  photoAlt: {
    en: 'Photo of the last alert',
    fr: 'Photo de la dernière alerte',
    de: 'Foto des letzten Alarms',
    es: 'Foto de la última alerta',
  },
  refresh: { en: 'Refresh', fr: 'Actualiser', de: 'Aktualisieren', es: 'Actualizar' },
};

function lastAlertItem(camera, nowMs) {
  const alert = camera.lastAlert;
  if (!alert) {
    return {
      label: TEXTS.lastAlert,
      icon: 'bell',
      value: TEXTS.noAlert,
      color: WIDGET_COLORS.SUCCESS,
    };
  }
  const label = ALERT_LABELS[alert.type] ?? ALERT_LABELS[ALERT_TYPES.OTHER];
  return {
    label: TEXTS.lastAlert,
    icon: 'bell',
    value: translate((lang) => `${label[lang]} · ${timeAgo(alert.ts, nowMs, lang)}`),
    color:
      nowMs / 1000 - alert.ts < RECENT_ALERT_SECONDS
        ? WIDGET_COLORS.WARNING
        : WIDGET_COLORS.NEUTRAL,
  };
}

/** The widget content of one camera. */
export function buildContent(camera, { nowMs, lastRefresh, ttlSeconds }) {
  const components = [
    { type: 'text', variant: 'heading', text: camera.displayName.slice(0, 40) },
    {
      type: 'value',
      label: TEXTS.alerts24h,
      icon: 'bell',
      device_feature: camera.ids.feature(FEATURE.ALERTS_24H),
    },
  ];
  if (camera.temperature !== null) {
    components.push({
      type: 'value',
      label: TEXTS.temperature,
      icon: 'thermometer',
      device_feature: camera.ids.feature(FEATURE.TEMPERATURE),
    });
  }
  if (camera.image) {
    components.push({ type: 'image', key: camera.image.key, alt: TEXTS.photoAlt, fit: 'contain' });
  }

  const items = [
    { label: TEXTS.camera, icon: 'video', ...STATUS_DISPLAY[camera.status] },
    lastAlertItem(camera, nowMs),
  ];
  if (camera.subscription?.service) {
    const state = camera.subscription.status ? ` (${camera.subscription.status})` : '';
    items.push({
      label: TEXTS.subscription,
      icon: 'award',
      value: `${camera.subscription.service}${state}`.slice(0, 40),
      color: camera.subscription.status === 'active' ? WIDGET_COLORS.INFO : WIDGET_COLORS.NEUTRAL,
    });
  }
  if (lastRefresh) {
    items.push({
      label: TEXTS.updated,
      icon: 'refresh-cw',
      value: translate((lang) => timeAgo(lastRefresh / 1000, nowMs, lang)),
      color: WIDGET_COLORS.NEUTRAL,
    });
  }
  components.push({ type: 'status', items });
  components.push({
    type: 'button',
    label: TEXTS.refresh,
    icon: 'refresh-cw',
    style: 'secondary',
    action: { key: WIDGET_ACTIONS.REFRESH },
  });
  return { ttl_seconds: ttlSeconds, components };
}

export const WIDGETS = {
  [BABY_MONITOR_WIDGET]: {
    // `settings.device` is the external id chosen in the widget settings
    // (`"source": "devices"`); without one, the first camera is shown.
    async get(gladys, { settings, coordinator, config, now }) {
      logger.debug(`onWidgetGet <- ${BABY_MONITOR_WIDGET}`);
      const cameras = coordinator.list();
      const camera =
        (settings?.device && coordinator.findByExternalId(settings.device)) || cameras[0];
      if (!camera) {
        return { ttl_seconds: 60, components: [{ type: 'text', text: TEXTS.noCamera }] };
      }
      return buildContent(camera, {
        nowMs: now(),
        lastRefresh: coordinator.lastRefresh,
        ttlSeconds: Math.min(3600, Math.max(10, config.poll_frequency)),
      });
    },

    // The core drops the cached content after a successful action: the
    // dashboards re-pull it, no nudge needed.
    async action(gladys, { actionKey, coordinator }) {
      logger.info(`onWidgetAction <- ${BABY_MONITOR_WIDGET}.${actionKey}`);
      if (actionKey !== WIDGET_ACTIONS.REFRESH) {
        throw new Error(`Unknown widget action: ${actionKey}`);
      }
      const { newAlerts } = await coordinator.refresh();
      return translate(
        (lang) =>
          ({
            en: `Refreshed, ${newAlerts} new alert(s)`,
            fr: `Actualisé, ${newAlerts} nouvelle(s) alerte(s)`,
            de: `Aktualisiert, ${newAlerts} neue(r) Alarm(e)`,
            es: `Actualizado, ${newAlerts} alerta(s) nueva(s)`,
          })[lang],
      );
    },
  },
};

/** Ask the core to re-pull every widget now (rate-limited core-side). */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
