import fastifyStatic from '@fastify/static';
import { stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { Config } from '../config.js';
import { envelope } from '../errors.js';
export const reservedPrefixes = ['/api', '/interno', '/health', '/ready', '/config.json', '/socket.io', '/assets'];
export const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);
export async function registerStatic(app: FastifyInstance, config: Config) {
  const root = config.frontendDistDir;
  const exists = await stat(root).then(s => s.isDirectory(), () => false);
  if (exists) await app.register(fastifyStatic, {
    root, serve: false, cacheControl: false,
    setHeaders(response, path) {
      if (path.endsWith('index.html')) response.header('Cache-Control', 'no-store');
      else if (under(relative(root, path).replaceAll('\\', '/'), 'assets')) response.header('Cache-Control', 'public, max-age=31536000, immutable');
    },
  });
  async function isFile(path: string) { return stat(path).then(s => s.isFile(), () => false); }
  app.setNotFoundHandler(async (request, reply) => {
    let path: string;
    try { path = decodeURIComponent(request.url.split('?')[0]); } catch { return reply.code(400).send(envelope(400)); }
    const reserved = reservedPrefixes.some(p => under(path, p));
    const blocked = reservedPrefixes.filter(p => p !== '/assets').some(p => under(path, p));
    const file = resolve(root, `.${path}`);
    const rel = relative(root, file);
    const contained = !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..\\') && !rel.startsWith('../');
    const present = exists && contained && !blocked && await isFile(file);
    if (present) {
      if (request.method !== 'GET') return reply.code(405).send(envelope(405));
      if (path.endsWith('/index.html')) reply.header('Cache-Control', 'no-store');
      else if (under(path, '/assets')) reply.header('Cache-Control', 'public, max-age=31536000, immutable');
      return reply.sendFile(rel.replaceAll('\\', '/'));
    }
    const last = path.split('/').filter(Boolean).at(-1) ?? '';
    const accept = String(request.headers.accept ?? '').toLowerCase();
    const acceptsHtml = !accept || accept.includes('text/html') || accept.includes('*/*');
    if (request.method === 'GET' && acceptsHtml && exists && !reserved && !last.includes('.') && await isFile(resolve(root, 'index.html'))) {
      return reply.header('Cache-Control', 'no-store').sendFile('index.html');
    }
    return reply.code(404).send(envelope(404));
  });
}
