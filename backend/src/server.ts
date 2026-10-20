import { configuration } from './config.js';
import { buildApp } from './app.js';

const config = configuration();
const app = await buildApp({ config });
try { await app.listen({ host: config.host, port: config.port }); }
catch (error) { app.log.error(error); await app.close(); process.exitCode = 1; }
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, async () => { await app.close(); });
