import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cognitoTimestamp, createSrpSession, padHex, secretHash } from '../src/cuboai/srp.js';

test('padHex gives an even, positive hex string like Cognito', () => {
  assert.equal(padHex(0xabcn), '0abc');
  assert.equal(padHex(0x1234n), '1234');
  assert.equal(padHex(0x8000n), '008000', 'a high first bit gets a 00 byte');
  assert.equal(padHex('f1'), '00f1');
  assert.equal(padHex('123'), '0123');
});

test('the signed timestamp has no leading zero on the day of the month', () => {
  assert.equal(cognitoTimestamp(new Date('2026-12-05T08:03:09Z')), 'Sat Dec 5 08:03:09 UTC 2026');
  assert.equal(cognitoTimestamp(new Date('2027-01-21T23:59:00Z')), 'Thu Jan 21 23:59:00 UTC 2027');
});

test('the secret hash is the HMAC of user and client id', () => {
  // Reference value computed with Python's hmac, like the HA integration.
  assert.equal(
    secretHash('user', 'client', 'secret'),
    'wvW87lzZoI+qQCVGmWVBJLlucdJ65huAVP1z+0MgA6E=',
  );
});

test('an SRP session refuses a degenerate server value', () => {
  const session = createSrpSession({ poolId: 'us-east-1_Pool' });
  assert.match(session.srpA, /^[0-9a-f]+$/);
  assert.throws(
    () =>
      session.passwordVerifier(
        { SRP_B: '0', SALT: '01', SECRET_BLOCK: '', USER_ID_FOR_SRP: 'u' },
        'password',
      ),
    /Invalid SRP_B/,
  );
});
