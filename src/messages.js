// -----------------------------------------------------------------------------
// User-facing texts shown by the code (connection status, action results,
// widget content), in the four languages of the manifest. Gladys picks the
// user's language from these multi-language objects.
// -----------------------------------------------------------------------------

import { AUTH_ERRORS } from './cuboai/client.js';

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

export const CONNECTION_MESSAGES = {
  [AUTH_ERRORS.MISSING_CREDENTIALS]: {
    en: 'Enter the email and password of your CuboAi account.',
    fr: 'Saisissez l’e-mail et le mot de passe de votre compte CuboAi.',
    de: 'Geben Sie die E-Mail-Adresse und das Passwort Ihres CuboAi-Kontos ein.',
    es: 'Introduzca el correo y la contraseña de su cuenta CuboAi.',
  },
  [AUTH_ERRORS.INVALID_CREDENTIALS]: {
    en: 'CuboAi refused the email or the password.',
    fr: 'CuboAi a refusé l’e-mail ou le mot de passe.',
    de: 'CuboAi hat die E-Mail-Adresse oder das Passwort abgelehnt.',
    es: 'CuboAi rechazó el correo o la contraseña.',
  },
  [AUTH_ERRORS.MFA_REQUIRED]: {
    en: 'Two-factor sign-in: enter the code you just received, then save within 3 minutes.',
    fr: 'Connexion à deux facteurs : saisissez le code reçu, puis enregistrez sous 3 minutes.',
    de: 'Zwei-Faktor-Anmeldung: Geben Sie den erhaltenen Code ein und speichern Sie binnen 3 Minuten.',
    es: 'Inicio en dos pasos: introduzca el código recibido y guarde en menos de 3 minutos.',
  },
  [AUTH_ERRORS.INVALID_MFA_CODE]: {
    en: 'CuboAi refused the two-factor code. Save again to receive a new one.',
    fr: 'CuboAi a refusé le code à deux facteurs. Enregistrez à nouveau pour en recevoir un autre.',
    de: 'CuboAi hat den Zwei-Faktor-Code abgelehnt. Speichern Sie erneut für einen neuen Code.',
    es: 'CuboAi rechazó el código de dos pasos. Guarde de nuevo para recibir otro.',
  },
  [AUTH_ERRORS.UNSUPPORTED_CHALLENGE]: {
    en: 'CuboAi asked for a sign-in step this integration does not support.',
    fr: 'CuboAi demande une étape de connexion que l’intégration ne gère pas.',
    de: 'CuboAi verlangt einen Anmeldeschritt, den die Integration nicht unterstützt.',
    es: 'CuboAi pide un paso de inicio de sesión que la integración no admite.',
  },
  unreachable: {
    en: 'The CuboAi cloud cannot be reached, retrying at the next refresh.',
    fr: 'Le cloud CuboAi est injoignable, nouvel essai au prochain rafraîchissement.',
    de: 'Die CuboAi-Cloud ist nicht erreichbar, neuer Versuch bei der nächsten Aktualisierung.',
    es: 'No se puede acceder a la nube de CuboAi, se reintentará en la próxima actualización.',
  },
};

/** A multi-language text for one language, English when missing. */
export function pick(text, language) {
  if (typeof text === 'string') {
    return text;
  }
  return text?.[language] ?? text?.en ?? '';
}

/** Build one multi-language object from a function of the language. */
export function translate(build) {
  return Object.fromEntries(LANGUAGES.map((language) => [language, build(language)]));
}

const AGO = {
  now: { en: 'just now', fr: 'à l’instant', de: 'gerade eben', es: 'ahora mismo' },
  minutes: {
    en: (n) => `${n} min ago`,
    fr: (n) => `il y a ${n} min`,
    de: (n) => `vor ${n} Min.`,
    es: (n) => `hace ${n} min`,
  },
  hours: {
    en: (n) => `${n} h ago`,
    fr: (n) => `il y a ${n} h`,
    de: (n) => `vor ${n} Std.`,
    es: (n) => `hace ${n} h`,
  },
  days: {
    en: (n) => `${n} d ago`,
    fr: (n) => `il y a ${n} j`,
    de: (n) => `vor ${n} T.`,
    es: (n) => `hace ${n} d`,
  },
};

/** "12 min ago" in the given language, from a timestamp in seconds. */
export function timeAgo(tsSeconds, nowMs, language) {
  const lang = LANGUAGES.includes(language) ? language : 'en';
  const minutes = Math.max(0, Math.floor((nowMs / 1000 - tsSeconds) / 60));
  if (minutes < 1) {
    return AGO.now[lang];
  }
  if (minutes < 60) {
    return AGO.minutes[lang](minutes);
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 48) {
    return AGO.hours[lang](hours);
  }
  return AGO.days[lang](Math.floor(hours / 24));
}
