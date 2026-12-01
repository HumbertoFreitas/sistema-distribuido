import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Config } from '../config.js';
import { GatewayError } from '../errors.js';
import { createAuthenticate } from '../auth/jwt.js';
const hopHeaders = new Set(['host', 'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'content-length', 'x-internal-service-token']);
export function registerProxy(app: FastifyInstance, config: Config) {
  const authenticate = createAuthenticate(app, config);
  for (const [prefix, upstream] of [
    ['/api/produtos', config.cardapioUrl], ['/api/mesas', config.pedidosUrl],
    ['/api/pedidos', config.pedidosUrl], ['/api/cozinha', config.cozinhaUrl],
  ]) {
    const protect = async (request: FastifyRequest) => {
      let pathname: string;
      try { pathname = decodeURIComponent(request.url.split('?')[0]); } catch { throw new GatewayError(400); }
      const segments = pathname.slice(prefix.length).split('/');
      if (segments.some(segment => ['interno', 'health', 'ready'].includes(segment))) throw new GatewayError(404);
      await authenticate(request);
    };
    app.route({
      method: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      url: prefix, onRequest: protect, handler: forward,
    });
    app.route({
      method: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      url: `${prefix}/*`, onRequest: protect, handler: forward,
    });
    async function forward(request: FastifyRequest, reply: FastifyReply) {
      const headers = { ...request.headers };
      const connectionTokens = String(headers.connection ?? '').toLowerCase().split(',').map(s => s.trim());
      for (const name of Object.keys(headers)) if (hopHeaders.has(name.toLowerCase()) || connectionTokens.includes(name.toLowerCase())) delete headers[name];
      // Identity is always the verified bearer, even if Connection named this header.
      headers.authorization = request.headers.authorization;
      let body: string | undefined;
      if (request.body !== undefined) {
        body = typeof request.body === 'string' ? request.body : JSON.stringify(request.body);
        headers['content-length'] = String(Buffer.byteLength(body));
      }
      const response = await new Promise<{ status: number; headers: import('node:http').IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
        let target: URL;
        try { target = new URL(upstream); } catch { reject(new GatewayError(503)); return; }
        if (!['http:', 'https:'].includes(target.protocol)) { reject(new GatewayError(503)); return; }
        const transport = target.protocol === 'https:' ? httpsRequest : httpRequest;
        const outgoing = transport(target, { method: request.method, path: request.raw.url, headers }, incoming => {
          const chunks: Buffer[] = [];
          incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
          incoming.on('error', () => reject(new GatewayError(503)));
          incoming.on('end', () => resolve({ status: incoming.statusCode ?? 502, headers: incoming.headers, body: Buffer.concat(chunks) }));
        });
        // Absolute deadline covers connection, headers and response body, including trickle responses.
        const timer = setTimeout(() => outgoing.destroy(new GatewayError(503)), config.upstreamTimeoutMs);
        outgoing.on('close', () => clearTimeout(timer));
        outgoing.on('error', () => reject(new GatewayError(503)));
        outgoing.end(body);
      });
      const responseConnection = String(response.headers.connection ?? '').toLowerCase().split(',').map(s => s.trim());
      for (const [name, value] of Object.entries(response.headers)) {
        if (value !== undefined && !hopHeaders.has(name) && !responseConnection.includes(name)) reply.header(name, value);
      }
      return reply.code(response.status).send(response.body);
    }
  }
}
