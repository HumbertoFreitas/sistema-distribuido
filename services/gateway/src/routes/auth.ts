import bcrypt from 'bcrypt';
import type { FastifyInstance } from 'fastify';
import type { Config } from '../config.js';
import { GatewayError } from '../errors.js';
import { publicUser } from '../auth/users.js';
import { createAuthenticate } from '../auth/jwt.js';
export function registerAuth(app: FastifyInstance, config: Config) {
  app.post('/api/auth/login', {
    onRequest: async () => { if (!config.authReady) throw new GatewayError(503); },
  }, async (request) => {
    const body = request.body;
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '') || !body || typeof body !== 'object' || Array.isArray(body)) throw new GatewayError(400);
    const b = body as Record<string, unknown>;
    if (Object.keys(b).length !== 2 || !Object.hasOwn(b, 'login') || !Object.hasOwn(b, 'senha')
      || typeof b.login !== 'string' || typeof b.senha !== 'string' || !b.login.trim() || b.senha === '') throw new GatewayError(400);
    const user = config.users.find(u => u.login === (b.login as string).trim());
    // bcrypt on Node accepts 2a/2b; normalize the equivalent 2y marker.
    if (!user || !await bcrypt.compare(b.senha, user.senhaHash.replace(/^\$2y\$/, '$2b$'))) throw new GatewayError(401);
    return { token: app.jwt.sign({ sub: user.id, role: user.role }), usuario: publicUser(user) };
  });
  app.get('/api/auth/me', { onRequest: createAuthenticate(app, config) }, async req => req.authenticatedUser);
}
