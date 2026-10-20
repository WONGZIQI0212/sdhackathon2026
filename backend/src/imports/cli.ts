import { resolve, join } from 'node:path';
import { configuration } from '../config.js';
import { JsonRepository } from '../repositories/json.js';
import { PostgresRepository } from '../repositories/postgres.js';
import { importLegacy } from './legacy.js';

const args = process.argv.slice(2), file = args.find(arg => !arg.startsWith('--'));
if (!file || args.some(arg => arg.startsWith('--') && !['--apply', '--dry-run'].includes(arg)) || (args.includes('--apply') && args.includes('--dry-run')))
  throw new Error('Usage: npm run import:legacy -- <source.json> [--dry-run | --apply]');
const config = configuration(), apply = args.includes('--apply'), source = resolve(process.env.INIT_CWD || process.cwd(), file);
if (apply && !config.databaseUrl && source === join(config.dataDirectory, 'project.json')) throw new Error('Source and target must be different.');
const repository = apply ? (config.databaseUrl ? new PostgresRepository(config.databaseUrl, config.projectId) : new JsonRepository(config.dataDirectory)) : undefined;
try { console.log(JSON.stringify(await importLegacy(source, repository, apply), null, 2)); }
finally { await repository?.close(); }
