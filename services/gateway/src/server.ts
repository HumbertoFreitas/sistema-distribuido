import { buildApp } from './app.js';
import { loadConfig } from './config.js';
const config = loadConfig();
const app = await buildApp();
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => { void app.close().catch(() => { process.exitCode = 1; }); });
}
try { await app.listen({ host: config.host, port: config.port }); }
catch { app.log.error('Gateway failed to listen'); process.exitCode = 1; await app.close(); }
