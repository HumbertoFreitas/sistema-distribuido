import Fastify, { type FastifyReply, type FastifyServerOptions } from 'fastify';
import { loadConfig, type Environment } from './config.js';
import { envelope, GatewayError, registerErrors } from './errors.js';
import { registerJwt } from './auth/jwt.js';
import { registerAuth } from './routes/auth.js';
import { registerSystem } from './routes/system.js';
import { registerProxy } from './routes/proxy.js';
import { registerStatic, under } from './routes/static.js';
export interface BuildOptions { env?: Environment; logger?: FastifyServerOptions['logger'] }
export async function buildApp({ env, logger = true }: BuildOptions = {}) {
  const config = loadConfig(env);
  const app = Fastify({
    exposeHeadRoutes: false,
    frameworkErrors(error, _request, reply: FastifyReply) {
      const status = error.code === 'FST_ERR_BAD_URL' ? 400 : 500;
      reply.code(status).send(envelope(status));
    },
    logger: logger === false ? false : {
      ...(typeof logger === 'object' ? logger : {}),
      base: { service: 'gateway' },
      redact: ['req.headers.authorization', 'req.headers["x-internal-service-token"]', 'req.body.senha', '*.senha', '*.senhaHash', '*.token'],
    },
  });
  registerErrors(app);
  app.addHook('onRequest', async request => {
    let path: string;
    try { path = decodeURIComponent(request.url.split('?')[0]); } catch { throw new GatewayError(400); }
    // Reject normalization ambiguities before any authenticated proxy can forward them.
    if (path.includes('\\') || path.includes('\0') || path.split('/').some(s => s === '.' || s === '..')) throw new GatewayError(404);
    if (under(path, '/interno')) throw new GatewayError(404);
    const methods: Record<string, string> = { '/health': 'GET', '/ready': 'GET', '/config.json': 'GET', '/api/auth/login': 'POST', '/api/auth/me': 'GET' };
    if (methods[path] && request.method !== methods[path]) throw new GatewayError(405);
  });
  await registerJwt(app, config);
  registerSystem(app, config);
  registerAuth(app, config);
  registerProxy(app, config);
  await registerStatic(app, config);
  await app.ready();
  return app;
}
