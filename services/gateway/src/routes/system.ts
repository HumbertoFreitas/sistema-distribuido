import type { FastifyInstance } from 'fastify';
import type { Config } from '../config.js';
export function registerSystem(app: FastifyInstance, config: Config) {
  app.get('/health', async () => ({ status: 'ok' }));
  app.get('/ready', async (_req, reply) => reply.code(config.authReady ? 200 : 503).send({ status: config.authReady ? 'ok' : 'not_ready' }));
  app.get('/config.json', async (_req, reply) => reply.header('Cache-Control', 'no-store').send({ socketUrl: config.socketPublicUrl }));
}
