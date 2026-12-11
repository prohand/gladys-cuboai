// Shared setup of the tests: a fake CuboAi cloud, a signed-in client and the
// SDK's fake Gladys, on a controllable clock.

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { CuboAiClient } from '../../src/cuboai/client.js';
import { createMemoryTokenStore } from '../../src/cuboai/tokenStore.js';
import { Coordinator } from '../../src/coordinator.js';
import { createFakeCloud } from './fakeCloud.js';

export const EMAIL = 'parent@example.com';
export const PASSWORD = 'correct horse';

// 2026-12-11T20:00:00Z, in seconds.
export const NOW_SECONDS = 1_797_019_200;

export function setup({ cloudOptions, config } = {}) {
  const clock = { ms: NOW_SECONDS * 1000 };
  const now = () => clock.ms;
  const cloud = createFakeCloud(cloudOptions);
  const client = new CuboAiClient({
    fetch: cloud.fetch,
    tokenStore: createMemoryTokenStore(),
    now,
  });
  client.setCredentials({ email: EMAIL, password: PASSWORD });
  const gladys = createFakeGladys({
    config: { email: EMAIL, password: PASSWORD, ...config },
  });
  const coordinator = new Coordinator({ gladys, client, now });
  return { clock, now, cloud, client, gladys, coordinator };
}
