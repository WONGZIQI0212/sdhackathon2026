import { existsSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

let root = dirname(fileURLToPath(import.meta.url));
while (!existsSync(join(root, 'frontend/public'))) {
  const parent = dirname(root);
  if (parent === root) throw new Error('Cannot locate the QuietSense repository.');
  root = parent;
}
export const repositoryRoot = root;
export function configuration(env: NodeJS.ProcessEnv = process.env) {
  const port = Number(env.BACKEND_PORT || 8788);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid BACKEND_PORT.');
  return {
    host: env.BACKEND_HOST || '127.0.0.1', port,
    databaseUrl: env.DATABASE_URL,
    projectId: env.QUIETSENSE_PROJECT_ID || '00000000-0000-4000-8000-000000000001',
    dataDirectory: resolve(env.QUIETSENSE_BACKEND_DATA_DIR || join(root, 'runtime/backend')),
    frontendDirectory: join(root, 'frontend/public'),
  };
}
