// -----------------------------------------------------------------------------
// A fake CuboAi cloud for the tests: a `fetch` that plays AWS Cognito (the
// server side of SRP, so the client's proof is really verified), the CuboAi
// mobile API (login, token refresh) and the data API. No network involved.
// -----------------------------------------------------------------------------

import { createHmac, randomBytes } from 'node:crypto';
import {
  N,
  g,
  k,
  computeU,
  computeX,
  internals,
  modPow,
  padHex,
  secretHash,
} from '../../src/cuboai/srp.js';
import { API, COGNITO, COGNITO_URL, MOBILE_API } from '../../src/cuboai/client.js';

const POOL_NAME = COGNITO.poolId.split('_')[1];

// A small valid JPEG (1×1 pixel).
export const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRof' +
    'Hh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwh' +
    'MjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAAR' +
    'CAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAA' +
    'AgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkK' +
    'FhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWG' +
    'h4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl' +
    '5ufo6erx8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCwooor8/P3E//Z',
  'base64',
);

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function fakeJwt(payload) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${part({ alg: 'none' })}.${part(payload)}.signature`;
}

/**
 * @param {object} [options]
 * @param {string} [options.email]
 * @param {string} [options.password]
 * @param {'SMS_MFA'|'SOFTWARE_TOKEN_MFA'|null} [options.mfa]
 * @param {string} [options.mfaCode]
 */
export function createFakeCloud({
  email = 'parent@example.com',
  password = 'correct horse',
  mfa = null,
  mfaCode = '123456',
} = {}) {
  const userId = 'a1b2c3d4-0000-4000-8000-1234567890ab';
  const salt = randomBytes(16).toString('hex');
  const verifier = modPow(g, computeX(POOL_NAME, userId, password, salt), N);
  let srpState = null;
  let accessCounter = 0;

  const cloud = {
    calls: [],
    cameras: [
      { device_id: 'CB01AAAA', license_id: 'LIC1', dev_admin_pwd: 'not-for-gladys' },
      { device_id: 'CB02BBBB', license_id: 'LIC2' },
    ],
    profiles: [
      { device_id: 'CB01AAAA', profile: JSON.stringify({ baby: 'Emma', gender: 1 }) },
      { device_id: 'CB02BBBB', profile: '{not json' },
    ],
    states: { CB01AAAA: 'online', CB02BBBB: 'offline' },
    alerts: [],
    subscriptions: [
      {
        device_id: 'CB01AAAA',
        service_id: 'Premium',
        status: 'active',
        service_end_date: '2027-07-19',
      },
    ],
    alertPageSize: 2,
    accessToken: null,
    refreshToken: 'cubo-refresh-0',
    refusedRefresh: false,
    logins: 0,
    mfaChallenges: 0,
    images: new Map(),

    /** Add an alert to the timeline, with a photo when `image` is true. */
    addAlert({ id, deviceId = 'CB01AAAA', type = 'CUBO_ALERT_CRY', ts, params, image = true }) {
      const url = image ? `https://eu-storage.getcubo.com/file/alert/${id}_thumb.jpeg` : null;
      if (url) {
        cloud.images.set(url, JPEG);
      }
      cloud.alerts.push({
        id,
        device_id: deviceId,
        type,
        ts,
        image: url,
        params: params ? JSON.stringify(params) : null,
        created: new Date(ts * 1000).toISOString(),
      });
    },

    /** The access token expires: the next data call gets a 401. */
    expireAccessToken() {
      cloud.accessToken = 'expired';
    },

    async fetch(url, init = {}) {
      const headers = init.headers ?? {};
      const parsed = new URL(url);
      cloud.calls.push({ method: init.method ?? 'GET', url });

      if (url === COGNITO_URL) {
        return cognito(headers['X-Amz-Target'].split('.')[1], JSON.parse(init.body));
      }
      if (url === `${MOBILE_API}/v2/user/login`) {
        if (headers['x-cb-authorization'] !== `Bearer cognito-access`) {
          return json(401, { message: 'Unauthorized' });
        }
        cloud.logins += 1;
        return json(200, { data: issueTokens() });
      }
      if (url === `${MOBILE_API}/v1/oauth/token`) {
        if (
          cloud.refusedRefresh ||
          headers['x-refresh-authorization'] !== `Bearer ${cloud.refreshToken}`
        ) {
          return json(401, { message: 'Unauthorized' });
        }
        return json(200, { data: issueTokens() });
      }
      if (cloud.images.has(url)) {
        if (headers['x-cspp-authorization'] !== `Bearer ${cloud.accessToken}`) {
          return new Response('', { status: 401 });
        }
        return new Response(cloud.images.get(url), { status: 200 });
      }
      if (url.startsWith(API)) {
        if (headers['x-cspp-authorization'] !== `Bearer ${cloud.accessToken}`) {
          return json(401, { message: 'Unauthorized' });
        }
        return data(parsed.pathname.slice(new URL(API).pathname.length), parsed.searchParams);
      }
      return json(404, { message: 'Not found' });
    },
  };

  function issueTokens() {
    accessCounter += 1;
    cloud.accessToken = `cubo-access-${accessCounter}`;
    cloud.refreshToken = `cubo-refresh-${accessCounter}`;
    return { access_token: cloud.accessToken, refresh_token: cloud.refreshToken };
  }

  function authenticated() {
    return json(200, {
      AuthenticationResult: {
        AccessToken: 'cognito-access',
        IdToken: fakeJwt({ sub: userId, email }),
        RefreshToken: 'cognito-refresh',
      },
    });
  }

  function cognito(target, body) {
    if (body.ClientId !== COGNITO.clientId) {
      return json(400, { __type: 'ResourceNotFoundException' });
    }
    if (target === 'InitiateAuth') {
      const params = body.AuthParameters;
      if (params.USERNAME !== email) {
        return json(400, { __type: 'UserNotFoundException' });
      }
      if (params.SECRET_HASH !== secretHash(email, COGNITO.clientId, COGNITO.clientSecret)) {
        return json(400, { __type: 'NotAuthorizedException' });
      }
      const b = BigInt(`0x${randomBytes(64).toString('hex')}`);
      const B = (k * verifier + modPow(g, b, N)) % N;
      srpState = {
        A: BigInt(`0x${params.SRP_A}`),
        b,
        B,
        secretBlock: randomBytes(32).toString('base64'),
      };
      return json(200, {
        ChallengeName: 'PASSWORD_VERIFIER',
        ChallengeParameters: {
          SALT: salt,
          SRP_B: B.toString(16),
          SECRET_BLOCK: srpState.secretBlock,
          USER_ID_FOR_SRP: userId,
          USERNAME: userId,
        },
      });
    }
    if (target === 'RespondToAuthChallenge' && body.ChallengeName === 'PASSWORD_VERIFIER') {
      const r = body.ChallengeResponses;
      if (r.SECRET_HASH !== secretHash(userId, COGNITO.clientId, COGNITO.clientSecret)) {
        return json(400, { __type: 'NotAuthorizedException' });
      }
      // The server side of SRP: S = (A · v^u)^b, independent of the password.
      const { A, b, B, secretBlock } = srpState;
      const u = computeU(A, B);
      const S = modPow(A * modPow(verifier, u, N), b, N);
      const key = internals.computeHkdf(
        Buffer.from(padHex(S), 'hex'),
        Buffer.from(padHex(u), 'hex'),
      );
      const expected = createHmac('sha256', key)
        .update(
          Buffer.concat([
            Buffer.from(POOL_NAME),
            Buffer.from(userId),
            Buffer.from(secretBlock, 'base64'),
            Buffer.from(r.TIMESTAMP),
          ]),
        )
        .digest('base64');
      if (r.PASSWORD_CLAIM_SIGNATURE !== expected || r.USERNAME !== userId) {
        return json(400, {
          __type: 'NotAuthorizedException',
          message: 'Incorrect username or password.',
        });
      }
      if (mfa) {
        cloud.mfaChallenges += 1;
        return json(200, { ChallengeName: mfa, Session: `mfa-session-${cloud.mfaChallenges}` });
      }
      return authenticated();
    }
    if (target === 'RespondToAuthChallenge' && body.ChallengeName === mfa) {
      const codeKey = mfa === 'SMS_MFA' ? 'SMS_MFA_CODE' : 'SOFTWARE_TOKEN_MFA_CODE';
      if (
        body.Session !== `mfa-session-${cloud.mfaChallenges}` ||
        body.ChallengeResponses[codeKey] !== mfaCode
      ) {
        return json(400, { __type: 'CodeMismatchException' });
      }
      return authenticated();
    }
    return json(400, { __type: 'InvalidParameterException' });
  }

  function data(path, query) {
    if (path === '/user/cameras') {
      return json(200, { data: cloud.cameras, profiles: cloud.profiles });
    }
    if (path === '/camera/state') {
      return json(200, { ts: '1767906872.88', state: cloud.states[query.get('device_id')] });
    }
    if (path === '/timeline/alerts') {
      const since = Number(query.get('since'));
      const page = cloud.alerts
        .filter((alert) => alert.ts >= since)
        .sort((a, b) => a.ts - b.ts)
        .slice(0, cloud.alertPageSize);
      return json(200, { data: page });
    }
    if (path === '/services/v1/subscribed') {
      return json(200, { code: 0, result: cloud.subscriptions });
    }
    return json(404, { message: 'Not found' });
  }

  cloud.fetch = cloud.fetch.bind(cloud);
  return cloud;
}
