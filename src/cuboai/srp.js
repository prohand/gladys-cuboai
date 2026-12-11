// -----------------------------------------------------------------------------
// AWS Cognito Secure Remote Password (SRP-6a), the sign-in the CuboAi app uses.
//
// The CuboAi user pool only accepts the USER_SRP_AUTH flow: the password never
// leaves the integration, Cognito receives a proof computed from it. This is
// the algorithm of amazon-cognito-identity-js (and of the Python `pycognito`
// the Home Assistant integration relies on), written with the BigInt and the
// crypto module of Node so the integration keeps a single runtime dependency.
// -----------------------------------------------------------------------------

import { createHash, createHmac, randomBytes } from 'node:crypto';

// The 3072-bit group of RFC 5054, the one Cognito uses.
const N_HEX =
  'FFFFFFFFFFFFFFFFC90FDAA22168C234C4C6628B80DC1CD1' +
  '29024E088A67CC74020BBEA63B139B22514A08798E3404DD' +
  'EF9519B3CD3A431B302B0A6DF25F14374FE1356D6D51C245' +
  'E485B576625E7EC6F44C42E9A637ED6B0BFF5CB6F406B7ED' +
  'EE386BFB5A899FA5AE9F24117C4B1FE649286651ECE45B3D' +
  'C2007CB8A163BF0598DA48361C55D39A69163FA8FD24CF5F' +
  '83655D23DCA3AD961C62F356208552BB9ED529077096966D' +
  '670C354E4ABC9804F1746C08CA18217C32905E462E36CE3B' +
  'E39E772C180E86039B2783A2EC07A28FB5C55DF06F4C52C9' +
  'DE2BCBF6955817183995497CEA956AE515D2261898FA0510' +
  '15728E5A8AAAC42DAD33170D04507A33A85521ABDF1CBA64' +
  'ECFB850458DBEF0A8AEA71575D060C7DB3970F85A6E1E4C7' +
  'ABF5AE8CDB0933D71E8C94E04A25619DCEE3D2261AD2EE6B' +
  'F12FFA06D98A0864D87602733EC86A64521F2B18177B200C' +
  'BBE117577A615D6C770988C0BAD946E208E24FA074E5AB31' +
  '43DB5BFCE0FD108E4B82D120A93AD2CAFFFFFFFFFFFFFFFF';

export const N = BigInt(`0x${N_HEX}`);
export const g = 2n;

/** Modular exponentiation on BigInt. */
export function modPow(base, exponent, modulus) {
  let result = 1n;
  let b = ((base % modulus) + modulus) % modulus;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) {
      result = (result * b) % modulus;
    }
    e >>= 1n;
    b = (b * b) % modulus;
  }
  return result;
}

/**
 * Hex of a positive BigInt as Cognito hashes it: an even number of digits, and
 * a leading `00` when the first byte has its high bit set (a positive number
 * in two's complement).
 */
export function padHex(value) {
  let hex = typeof value === 'bigint' ? value.toString(16) : value;
  if (hex.length % 2 === 1) {
    hex = `0${hex}`;
  } else if ('89abcdefABCDEF'.includes(hex[0])) {
    hex = `00${hex}`;
  }
  return hex;
}

/** SHA-256 of a buffer, as 64 hex digits. */
function hash(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

/** SHA-256 of the bytes a hex string encodes. */
export function hexHash(hex) {
  return hash(Buffer.from(hex, 'hex'));
}

export const k = BigInt(`0x${hexHash(`${padHex(N)}${padHex(g)}`)}`);

/** HKDF of Cognito: 16 bytes derived from S, salted with u. */
function computeHkdf(ikm, salt) {
  const info = Buffer.concat([Buffer.from('Caldera Derived Key', 'utf8'), Buffer.from([1])]);
  const prk = createHmac('sha256', salt).update(ikm).digest();
  return createHmac('sha256', prk).update(info).digest().subarray(0, 16);
}

/** x = H(salt | H(poolName | userId | ':' | password)) */
export function computeX(poolName, userId, password, saltHex) {
  const userHash = hash(Buffer.from(`${poolName}${userId}:${password}`, 'utf8'));
  return BigInt(`0x${hexHash(`${padHex(saltHex)}${userHash}`)}`);
}

/** u = H(A | B) */
export function computeU(A, B) {
  return BigInt(`0x${hexHash(`${padHex(A)}${padHex(B)}`)}`);
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The TIMESTAMP Cognito signs, `ddd MMM D HH:mm:ss UTC YYYY` in UTC, the day
 * of the month WITHOUT a leading zero (a zero-padded day fails the proof).
 */
export function cognitoTimestamp(date = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return (
    `${DAYS[date.getUTCDay()]} ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()} ` +
    `${two(date.getUTCHours())}:${two(date.getUTCMinutes())}:${two(date.getUTCSeconds())} ` +
    `UTC ${date.getUTCFullYear()}`
  );
}

/** SECRET_HASH of an app client that has a secret: HMAC(secret, user | client). */
export function secretHash(username, clientId, clientSecret) {
  return createHmac('sha256', clientSecret).update(`${username}${clientId}`).digest('base64');
}

/**
 * One SRP session: holds the random `a` between the two steps of the sign-in.
 * `randomA` is injectable for the tests.
 */
export function createSrpSession({ poolId, randomA } = {}) {
  const poolName = poolId.split('_')[1];
  let a;
  let A;
  do {
    a = randomA ?? BigInt(`0x${randomBytes(128).toString('hex')}`);
    A = modPow(g, a, N);
  } while (A % N === 0n);

  return {
    /** SRP_A, sent with InitiateAuth. */
    srpA: A.toString(16),

    /**
     * Answer the PASSWORD_VERIFIER challenge.
     * @param {{ SALT: string, SRP_B: string, SECRET_BLOCK: string, USER_ID_FOR_SRP: string }} params
     * @param {string} password
     * @param {Date} [now]
     */
    passwordVerifier(params, password, now = new Date()) {
      const B = BigInt(`0x${params.SRP_B}`);
      if (B % N === 0n) {
        throw new Error('Invalid SRP_B received from Cognito');
      }
      const userId = params.USER_ID_FOR_SRP;
      const u = computeU(A, B);
      if (u === 0n) {
        throw new Error('Invalid SRP parameters received from Cognito');
      }
      const x = computeX(poolName, userId, password, params.SALT);
      const gx = modPow(g, x, N);
      const base = (((B - k * gx) % N) + N) % N;
      const S = modPow(base, a + u * x, N);
      const key = computeHkdf(Buffer.from(padHex(S), 'hex'), Buffer.from(padHex(u), 'hex'));
      const timestamp = cognitoTimestamp(now);
      const signature = createHmac('sha256', key)
        .update(
          Buffer.concat([
            Buffer.from(poolName, 'utf8'),
            Buffer.from(userId, 'utf8'),
            Buffer.from(params.SECRET_BLOCK, 'base64'),
            Buffer.from(timestamp, 'utf8'),
          ]),
        )
        .digest('base64');
      return {
        USERNAME: userId,
        PASSWORD_CLAIM_SECRET_BLOCK: params.SECRET_BLOCK,
        PASSWORD_CLAIM_SIGNATURE: signature,
        TIMESTAMP: timestamp,
      };
    },
  };
}

// Exported for the tests, which play the server side of the exchange.
export const internals = { computeHkdf };
