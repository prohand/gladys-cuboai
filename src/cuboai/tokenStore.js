// -----------------------------------------------------------------------------
// Persistence of the CuboAi token pair under /data, the only writable volume of
// the container (the rootfs is read-only). Keeping the pair across restarts
// spares a new sign-in — and a new two-factor code — at every restart.
// -----------------------------------------------------------------------------

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const DEFAULT_DATA_DIR = process.env.CUBOAI_DATA_DIR || '/data';

const FILE_NAME = 'cuboai-session.json';

/**
 * @param {string} [dataDir]
 * @returns {{ load(): Promise<object|null>, save(tokens: object): Promise<void> }}
 */
export function createTokenStore(dataDir = DEFAULT_DATA_DIR) {
  const path = join(dataDir, FILE_NAME);
  return {
    async load() {
      try {
        return JSON.parse(await readFile(path, 'utf8'));
      } catch {
        return null;
      }
    },
    async save(tokens) {
      await mkdir(dataDir, { recursive: true });
      const tmp = `${path}.tmp`;
      // Readable by the integration's user only: the file holds a session.
      await writeFile(tmp, JSON.stringify(tokens), { mode: 0o600 });
      await rename(tmp, path);
    },
  };
}

/** In-memory store, for the tests. */
export function createMemoryTokenStore(initial = null) {
  let value = initial;
  return {
    async load() {
      return value;
    },
    async save(tokens) {
      value = tokens;
    },
    get value() {
      return value;
    },
  };
}
