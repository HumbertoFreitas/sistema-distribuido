import jwt from '@fastify/jwt';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Config } from '../config.js';
import { GatewayError } from '../errors.js';
import { isRole, isUuid, publicUser, type PublicUser } from './users.js';
declare module 'fastify' { interface FastifyRequest { authenticatedUser: PublicUser | null } }
export async function registerJwt(app: FastifyInstance, config: Config) {
  app.decorateRequest('authenticatedUser', null);
  if (config.authReady) await app.register(jwt, {
    secret: config.jwtSecret!, sign: { algorithm: 'HS256', expiresIn: config.jwtExpiresIn },
    verify: { algorithms: ['HS256'] },
  });
}
export function createAuthenticate(app: FastifyInstance, config: Config) {
  return async function authenticate(request: FastifyRequest) {
    if (!config.authReady) throw new GatewayError(503);
    const authorization = request.headers.authorization;
    if (!authorization || !/^Bearer [^\s]+$/i.test(authorization)) throw new GatewayError(401);
    try {
      const claims = app.jwt.verify<Record<string, unknown>>(authorization.slice(7));
      if (!isUuid(claims.sub) || !isRole(claims.role) || typeof claims.exp !== 'number'
        || !Number.isSafeInteger(claims.exp) || claims.exp <= Math.floor(Date.now() / 1000)) throw new Error('Invalid claims');
      const user = config.users.find(u => u.id === claims.sub && u.role === claims.role);
      if (!user) throw new Error('Unknown identity');
      request.authenticatedUser = publicUser(user);
    } catch { throw new GatewayError(401); }
  };
}
