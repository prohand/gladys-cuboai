// -----------------------------------------------------------------------------
// CuboAi cloud client.
//
// The endpoints are those of the CuboAi mobile app, as documented by the Home
// Assistant integration (github.com/niruse/cuboai, docs/api-findings.md):
//   1. AWS Cognito sign-in (SRP, optional two-factor code);
//   2. `mobile-api.getcubo.com/v2/user/login` trades the Cognito token for a
//      CuboAi token pair, renewed with `/v1/oauth/token`;
//   3. `api.getcubo.com/prod/...` serves the read-only data: cameras, their
//      online state, the alert timeline (with photos) and the subscriptions.
// The cloud exposes no command (night light, lullabies and video go through a
// proprietary peer-to-peer protocol): this client only reads.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { createSrpSession, secretHash } from './srp.js';

const logger = createLogger({ name: 'cuboai-client' });

// Public identifiers of the CuboAi app's Cognito client (embedded in the app,
// the same for every user).
export const COGNITO = {
  region: 'us-east-1',
  poolId: 'us-east-1_Wr7vffd5Y',
  clientId: '1gvbkmngl920rtp6hlbp6057ue',
  clientSecret: '1ot7h8m3t83g0g4b7ais7ilcf12o44cvr9cbgad0t90kcpno56jr',
};

export const COGNITO_URL = `https://cognito-idp.${COGNITO.region}.amazonaws.com/`;
export const MOBILE_API = 'https://mobile-api.getcubo.com';
export const API = 'https://api.getcubo.com/prod';

// The API expects the user agent of the Android app.
const USER_AGENT = 'okhttp/4.12.0';

// Cognito keeps a two-factor challenge open for 3 minutes.
const MFA_SESSION_TTL_MS = 3 * 60 * 1000;

// The alert timeline is paged by time: a safety cap on the pages walked.
const MAX_ALERT_PAGES = 20;

const REQUEST_TIMEOUT_MS = 15_000;

/**
 * An error the user must act on (wrong password, two-factor code needed...).
 * `code` is stable, `message` is the English text for the logs.
 */
export class CuboAiAuthError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'CuboAiAuthError';
    this.code = code;
  }
}

export const AUTH_ERRORS = {
  MISSING_CREDENTIALS: 'missing_credentials',
  INVALID_CREDENTIALS: 'invalid_credentials',
  MFA_REQUIRED: 'mfa_required',
  INVALID_MFA_CODE: 'invalid_mfa_code',
  UNSUPPORTED_CHALLENGE: 'unsupported_challenge',
};

/** An HTTP error of the CuboAi or Cognito API. */
export class CuboAiHttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'CuboAiHttpError';
    this.status = status;
  }
}

/** The `sub` claim of a Cognito ID token: the account's stable id. */
export function decodeJwtSub(token) {
  const payload = String(token).split('.')[1];
  if (!payload) {
    throw new Error('Malformed ID token');
  }
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')).sub;
}

/** Parse a JSON string field of the API, `{}` when it is not valid. */
export function parseJsonField(value) {
  if (value && typeof value === 'object') {
    return value;
  }
  try {
    const parsed = JSON.parse(value ?? '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Pair each camera of `/user/cameras` with its baby profile. The `data` list
 * is the authoritative camera list (a new camera may have no profile yet);
 * a profile only gives the camera its baby's name.
 */
export function parseCameras(body) {
  const names = new Map();
  for (const profile of body?.profiles ?? []) {
    const baby = parseJsonField(profile.profile).baby;
    if (profile.device_id && typeof baby === 'string' && baby.trim()) {
      names.set(profile.device_id, baby.trim());
    }
  }
  const cameras = [];
  const seen = new Set();
  for (const item of body?.data ?? []) {
    const deviceId = item?.device_id;
    if (!deviceId || seen.has(deviceId)) {
      continue;
    }
    seen.add(deviceId);
    cameras.push({ deviceId: String(deviceId), name: names.get(deviceId) ?? null });
  }
  for (const [deviceId, name] of names) {
    if (!seen.has(deviceId)) {
      seen.add(deviceId);
      cameras.push({ deviceId: String(deviceId), name });
    }
  }
  return cameras;
}

export class CuboAiClient {
  /**
   * @param {object} options
   * @param {typeof fetch} [options.fetch] injectable for the tests
   * @param {{ load(): Promise<object|null>, save(tokens: object): Promise<void> }} options.tokenStore
   * @param {() => number} [options.now]
   */
  constructor({ fetch = globalThis.fetch, tokenStore, now = () => Date.now() }) {
    this.fetch = fetch;
    this.tokenStore = tokenStore;
    this.now = now;
    this.credentials = { email: '', password: '', mfaCode: '' };
    this.tokens = null;
    this.pendingMfa = null;
    this.loaded = false;
  }

  /** New credentials from the configuration. A changed account drops the tokens. */
  setCredentials({ email = '', password = '', mfaCode = '' } = {}) {
    const normalizedEmail = String(email).trim();
    if (normalizedEmail.toLowerCase() !== this.credentials.email.toLowerCase()) {
      this.tokens = null;
      this.pendingMfa = null;
      this.loaded = false;
    }
    this.credentials = {
      email: normalizedEmail,
      password: String(password),
      mfaCode: String(mfaCode ?? '').replace(/\s+/g, ''),
    };
  }

  hasCredentials() {
    return Boolean(this.credentials.email && this.credentials.password);
  }

  // --- Low-level HTTP --------------------------------------------------------

  async httpJson(url, { method = 'GET', headers = {}, body } = {}) {
    const response = await this.fetch(url, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const text = await response.text();
    let json;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    if (!response.ok) {
      // Never echo the body: it can carry tokens. Cognito errors name their type.
      const reason = json?.__type ?? json?.message ?? response.statusText ?? '';
      throw new CuboAiHttpError(
        response.status,
        `HTTP ${response.status} on ${new URL(url).pathname} ${reason}`.trim(),
      );
    }
    return json;
  }

  cognito(target, payload) {
    return this.httpJson(COGNITO_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': `AWSCognitoIdentityProviderService.${target}`,
      },
      body: JSON.stringify(payload),
    });
  }

  // --- Sign-in ---------------------------------------------------------------

  /** Make sure a CuboAi token pair is available (stored, or a new sign-in). */
  async ensureSession() {
    if (this.tokens) {
      return;
    }
    if (!this.loaded) {
      this.loaded = true;
      const stored = await this.tokenStore.load();
      if (
        stored?.access_token &&
        stored?.refresh_token &&
        String(stored.email ?? '').toLowerCase() === this.credentials.email.toLowerCase()
      ) {
        this.tokens = stored;
        return;
      }
    }
    await this.login();
  }

  /**
   * Full sign-in: Cognito SRP (and two-factor code), then the CuboAi login.
   * Throws a CuboAiAuthError the user must act on.
   */
  async login() {
    const { email, password, mfaCode } = this.credentials;
    if (!email || !password) {
      throw new CuboAiAuthError(AUTH_ERRORS.MISSING_CREDENTIALS, 'Email and password required');
    }

    // Second step of an SMS two-factor sign-in: the code answers the
    // challenge opened by the previous attempt.
    if (
      this.pendingMfa &&
      mfaCode &&
      this.pendingMfa.email === email &&
      this.now() - this.pendingMfa.createdAt < MFA_SESSION_TTL_MS
    ) {
      const pending = this.pendingMfa;
      this.pendingMfa = null;
      const result = await this.answerMfa(pending, mfaCode);
      return this.finishLogin(result);
    }

    const srp = createSrpSession({ poolId: COGNITO.poolId });
    let started;
    try {
      started = await this.cognito('InitiateAuth', {
        AuthFlow: 'USER_SRP_AUTH',
        ClientId: COGNITO.clientId,
        AuthParameters: {
          USERNAME: email,
          SRP_A: srp.srpA,
          SECRET_HASH: secretHash(email, COGNITO.clientId, COGNITO.clientSecret),
        },
      });
    } catch (err) {
      throw this.toAuthError(err);
    }
    if (started?.ChallengeName !== 'PASSWORD_VERIFIER') {
      throw new CuboAiAuthError(
        AUTH_ERRORS.UNSUPPORTED_CHALLENGE,
        `Unexpected Cognito challenge ${started?.ChallengeName}`,
      );
    }

    const params = started.ChallengeParameters;
    const responses = srp.passwordVerifier(params, password, new Date(this.now()));
    responses.SECRET_HASH = secretHash(
      params.USER_ID_FOR_SRP,
      COGNITO.clientId,
      COGNITO.clientSecret,
    );
    let verified;
    try {
      verified = await this.cognito('RespondToAuthChallenge', {
        ChallengeName: 'PASSWORD_VERIFIER',
        ClientId: COGNITO.clientId,
        ChallengeResponses: responses,
        ...(started.Session ? { Session: started.Session } : {}),
      });
    } catch (err) {
      throw this.toAuthError(err);
    }

    if (verified?.AuthenticationResult) {
      return this.finishLogin(verified.AuthenticationResult);
    }

    const challenge = verified?.ChallengeName;
    if (challenge !== 'SMS_MFA' && challenge !== 'SOFTWARE_TOKEN_MFA') {
      throw new CuboAiAuthError(
        AUTH_ERRORS.UNSUPPORTED_CHALLENGE,
        `Unsupported Cognito challenge ${challenge}`,
      );
    }
    const pending = {
      email,
      challenge,
      session: verified.Session,
      username: params.USER_ID_FOR_SRP,
      createdAt: this.now(),
    };
    // An authenticator app code is valid now: answer at once. An SMS code
    // was just sent: the one in the configuration, if any, is an old one.
    if (challenge === 'SOFTWARE_TOKEN_MFA' && mfaCode) {
      return this.finishLogin(await this.answerMfa(pending, mfaCode));
    }
    this.pendingMfa = pending;
    throw new CuboAiAuthError(AUTH_ERRORS.MFA_REQUIRED, `Two-factor code required (${challenge})`);
  }

  async answerMfa(pending, code) {
    const codeKey =
      pending.challenge === 'SOFTWARE_TOKEN_MFA' ? 'SOFTWARE_TOKEN_MFA_CODE' : 'SMS_MFA_CODE';
    try {
      const result = await this.cognito('RespondToAuthChallenge', {
        ChallengeName: pending.challenge,
        ClientId: COGNITO.clientId,
        Session: pending.session,
        ChallengeResponses: {
          USERNAME: pending.username,
          [codeKey]: code,
          SECRET_HASH: secretHash(pending.username, COGNITO.clientId, COGNITO.clientSecret),
        },
      });
      if (!result?.AuthenticationResult) {
        throw new CuboAiAuthError(AUTH_ERRORS.INVALID_MFA_CODE, 'Two-factor code refused');
      }
      return result.AuthenticationResult;
    } catch (err) {
      if (err instanceof CuboAiAuthError) {
        throw err;
      }
      if (err instanceof CuboAiHttpError && err.status === 400) {
        throw new CuboAiAuthError(AUTH_ERRORS.INVALID_MFA_CODE, 'Two-factor code refused');
      }
      throw err;
    }
  }

  async finishLogin(authResult) {
    const uuid = decodeJwtSub(authResult.IdToken);
    const body = await this.httpJson(`${MOBILE_API}/v2/user/login`, {
      method: 'POST',
      headers: {
        'User-Agent': USER_AGENT,
        'Content-Type': 'application/json; charset=UTF-8',
        'x-cb-authorization': `Bearer ${authResult.AccessToken}`,
        'x-cspp-authorization': '',
        'x-refresh-authorization': '',
      },
      body: JSON.stringify({
        version: '2396',
        lang: 'en',
        mobile_uuid: uuid,
        provider: 'Yun',
        push_token: 'gladys',
        timezone: 0,
        tp: 'Android',
        uid_p: uuid,
        uname_p: this.credentials.email,
        device_model: 'gladys-assistant',
        zone_name: 'GMT',
      }),
    });
    const data = body?.data ?? body;
    if (!data?.access_token || !data?.refresh_token) {
      throw new Error('CuboAi login returned no token');
    }
    await this.storeTokens({ access_token: data.access_token, refresh_token: data.refresh_token });
    logger.info('Signed in to the CuboAi cloud');
  }

  async storeTokens({ access_token, refresh_token }) {
    this.tokens = { email: this.credentials.email, access_token, refresh_token };
    await this.tokenStore.save(this.tokens);
  }

  /** Map a Cognito refusal to what the user must fix. */
  toAuthError(err) {
    if (err instanceof CuboAiHttpError && err.status === 400) {
      return new CuboAiAuthError(AUTH_ERRORS.INVALID_CREDENTIALS, err.message);
    }
    return err;
  }

  /** Renew the CuboAi token pair; falls back to a full sign-in when refused. */
  async refresh() {
    try {
      const body = await this.httpJson(`${MOBILE_API}/v1/oauth/token`, {
        method: 'POST',
        headers: {
          'User-Agent': USER_AGENT,
          'x-cb-authorization': '',
          'x-cspp-authorization': '',
          'x-refresh-authorization': `Bearer ${this.tokens.refresh_token}`,
        },
      });
      const data = body?.data ?? body;
      if (!data?.access_token) {
        throw new CuboAiHttpError(401, 'Token refresh returned no access token');
      }
      await this.storeTokens({
        access_token: data.access_token,
        refresh_token: data.refresh_token ?? this.tokens.refresh_token,
      });
    } catch (err) {
      if (err instanceof CuboAiHttpError && (err.status === 400 || err.status === 401)) {
        logger.warn('CuboAi session refused, signing in again');
        this.tokens = null;
        await this.login();
        return;
      }
      throw err;
    }
  }

  // --- Data API --------------------------------------------------------------

  /** GET on the data API, renewing the session once on a 401. */
  async get(path) {
    await this.ensureSession();
    const call = () =>
      this.httpJson(`${API}${path}`, {
        headers: {
          'User-Agent': USER_AGENT,
          'Content-Type': 'application/json',
          'x-cspp-authorization': `Bearer ${this.tokens.access_token}`,
        },
      });
    try {
      return await call();
    } catch (err) {
      if (err instanceof CuboAiHttpError && err.status === 401) {
        await this.refresh();
        return call();
      }
      throw err;
    }
  }

  /** The cameras of the account: `[{ deviceId, name }]`. */
  async getCameras() {
    return parseCameras(await this.get('/user/cameras'));
  }

  /** The cloud state of a camera: 'online', 'offline', 'disconnect'... */
  async getCameraState(deviceId) {
    const body = await this.get(`/camera/state?device_id=${encodeURIComponent(deviceId)}`);
    return typeof body?.state === 'string' ? body.state : 'unknown';
  }

  /**
   * Every alert of the account since `sinceSeconds` (all cameras: the API
   * ignores a device filter). The timeline is paged by time: walk it forward
   * from the newest timestamp of each page.
   */
  async getAlerts(sinceSeconds) {
    const alerts = new Map();
    let since = Math.floor(sinceSeconds);
    for (let page = 0; page < MAX_ALERT_PAGES; page += 1) {
      const body = await this.get(`/timeline/alerts?since=${since}`);
      const data = Array.isArray(body?.data) ? body.data : [];
      if (data.length === 0) {
        break;
      }
      let maxTs = since;
      for (const alert of data) {
        if (alert?.id !== undefined) {
          alerts.set(alert.id, alert);
        }
        if (Number(alert?.ts) > maxTs) {
          maxTs = Number(alert.ts);
        }
      }
      if (maxTs + 1 <= since) {
        break;
      }
      since = maxTs + 1;
    }
    return [...alerts.values()];
  }

  /** The subscriptions of the account: `[{ device_id, service_id, status, service_end_date }]`. */
  async getSubscriptions() {
    const body = await this.get('/services/v1/subscribed');
    return Array.isArray(body?.result) ? body.result : [];
  }

  /** Download an alert photo (served by CuboAi storage with the same token). */
  async downloadImage(url) {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('getcubo.com')) {
      throw new Error(`Refusing to download an image outside getcubo.com: ${parsed.hostname}`);
    }
    await this.ensureSession();
    const call = () =>
      this.fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          'x-cspp-authorization': `Bearer ${this.tokens.access_token}`,
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    let response = await call();
    if (response.status === 401) {
      await this.refresh();
      response = await call();
    }
    if (!response.ok) {
      throw new CuboAiHttpError(response.status, `HTTP ${response.status} on alert image`);
    }
    return Buffer.from(await response.arrayBuffer());
  }
}
