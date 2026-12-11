// -----------------------------------------------------------------------------
// Entry point of the CuboAi integration for Gladys Assistant.
//
// SDK wiring only: the handlers are registered by src/app.js BEFORE connect().
// The Gladys supervisor provides GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN
// and GLADYS_INTEGRATION_SELECTOR: `new GladysIntegration()` reads them.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { createApp } from './src/app.js';
import { CuboAiClient } from './src/cuboai/client.js';
import { createTokenStore } from './src/cuboai/tokenStore.js';

const gladys = new GladysIntegration();

// The CuboAi session is kept under /data, the only writable volume.
const client = new CuboAiClient({ tokenStore: createTokenStore() });

const app = createApp(gladys, { client });

// The SDK disconnects cleanly and exits with code 0 on SIGTERM/SIGINT.
gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
  app.stop();
});

logger.info('Starting the CuboAi integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
