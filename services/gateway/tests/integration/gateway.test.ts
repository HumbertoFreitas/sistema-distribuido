import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createServer, type RequestListener } from 'node:http';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcrypt';
import { buildApp } from '../../src/app.js';
import type { Environment } from '../../src/config.js';
const secret = 'gateway-integration-test-secret';
const password = ' secret ';
const user = { id: '11111111-1111-4111-8111-111111111111', login: 'garcom', senhaHash: await bcrypt.hash(password, 4), role: 'garcom' };
const env: Environment = { JWT_SECRET: secret, AUTH_USERS_JSON: JSON.stringify([user]), FRONTEND_DIST_DIR: fileURLToPath(new URL('../../node_modules/.missing-dist', import.meta.url)) };
async function appFor(t: TestContext, overrides: Environment = {}) {
  const app = await buildApp({ env: { ...env, ...overrides }, logger: false });
  t.after(() => app.close()); return app;
}
function token(claims: Record<string, unknown> = {}, algorithm = 'HS256') {
  const header = Buffer.from(JSON.stringify({ alg: algorithm, typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: user.id, role: user.role, exp: Math.floor(Date.now() / 1000) + 3600, ...claims })).toString('base64url');
  const input = `${header}.${payload}`;
  return `${input}.${algorithm === 'none' ? '' : createHmac(algorithm === 'HS384' ? 'sha384' : algorithm === 'HS512' ? 'sha512' : 'sha256', secret).update(input).digest('base64url')}`;
}
function error(response: { statusCode: number; json(): any }, status: number, code: string) {
  assert.equal(response.statusCode, status); assert.equal(response.json().error.code, code);
  assert.deepEqual(Object.keys(response.json()), ['error']);
  assert.deepEqual(Object.keys(response.json().error).sort(), ['code', 'message']);
}
async function upstream(t: TestContext, handler: RequestListener) {
  const server = createServer(handler);
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  return { server, url: `http://127.0.0.1:${address.port}` };
}
test('health, readiness and config are public and auth misconfiguration does not prevent boot', async t => {
  for (const overrides of [{}, { JWT_SECRET: undefined }, { AUTH_USERS_JSON: 'invalid' }, { AUTH_USERS_JSON: '[]' }]) {
    const app = await appFor(t, overrides);
    const ready = !Object.keys(overrides).length;
    assert.deepEqual((await app.inject('/health')).json(), { status: 'ok' });
    const response = await app.inject('/ready');
    assert.equal(response.statusCode, ready ? 200 : 503);
    assert.deepEqual(response.json(), { status: ready ? 'ok' : 'not_ready' });
    const config = await app.inject('/config.json');
    assert.equal(config.statusCode, 200); assert.equal(config.headers['cache-control'], 'no-store');
    assert.deepEqual(config.json(), { socketUrl: 'http://localhost:3001' });
    if (!ready) {
      error(await app.inject({ method: 'POST', url: '/api/auth/login', payload: { login: user.login, senha: password } }), 503, 'DEPENDENCY_UNAVAILABLE');
      for (const url of ['/api/auth/me', '/api/produtos']) error(await app.inject(url), 503, 'DEPENDENCY_UNAVAILABLE');
    }
  }
});
test('login trims only login, signs HS256 for eight hours and me returns public user directly', async t => {
  const app = await appFor(t);
  const response = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { login: ' garcom ', senha: password } });
  assert.equal(response.statusCode, 200);
  const body = response.json();
  const expected = { id: user.id, login: user.login, role: user.role };
  assert.deepEqual(body.usuario, expected);
  assert.equal(JSON.parse(Buffer.from(body.token.split('.')[0], 'base64url').toString()).alg, 'HS256');
  const claims = JSON.parse(Buffer.from(body.token.split('.')[1], 'base64url').toString());
  assert.equal(claims.exp - claims.iat, 8 * 3600); assert.equal(claims.sub, user.id); assert.equal(claims.role, user.role);
  const me = await app.inject({ url: '/api/auth/me', headers: { authorization: `Bearer ${body.token}` } });
  assert.equal(me.statusCode, 200); assert.deepEqual(me.json(), expected);
  for (const senha of ['secret', 'bad', ' secret', 'secret ']) error(await app.inject({ method: 'POST', url: '/api/auth/login', payload: { login: user.login, senha } }), 401, 'UNAUTHORIZED');
  error(await app.inject({ method: 'POST', url: '/api/auth/login', payload: { login: 'unknown', senha: password } }), 401, 'UNAUTHORIZED');
});
test('login rejects malformed JSON, content types, unknown keys, nonobjects and invalid fields', async t => {
  const app = await appFor(t);
  for (const payload of [null, [], {}, { login: user.login }, { senha: password }, { login: 1, senha: password }, { login: user.login, senha: 1 }, { login: '  ', senha: password }, { login: user.login, senha: '' }, { login: user.login, senha: password, role: 'gerente' }, { login: user.login, senha: password, garcomId: user.id }]) {
    error(await app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': 'application/json' }, payload: JSON.stringify(payload) }), 400, 'VALIDATION_ERROR');
  }
  for (const [contentType, payload] of [['application/json', '{'], ['application/json', ''], ['text/plain', '{}'], ['application/octet-stream', '{}']]) error(await app.inject({ method: 'POST', url: '/api/auth/login', headers: { 'content-type': contentType }, payload }), 400, 'VALIDATION_ERROR');
});
test('login supports all configured roles and bcrypt 2y credentials', async t => {
  const users = ['garcom', 'cozinha', 'gerente'].map((role, i) => ({ ...user, id: `${i + 1}1111111-1111-4111-8111-111111111111`, login: role, role, senhaHash: user.senhaHash.replace('$2b$', '$2y$') }));
  const app = await appFor(t, { AUTH_USERS_JSON: JSON.stringify(users) });
  for (const configured of users) {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { login: configured.login, senha: password } });
    assert.equal(login.statusCode, 200);
    const me = await app.inject({ url: '/api/auth/me', headers: { authorization: `Bearer ${login.json().token}` } });
    assert.equal(me.statusCode, 200);
    assert.deepEqual(me.json(), { id: configured.id, login: configured.login, role: configured.role });
  }
});
test('unexpected errors return a safe internal error envelope', async t => {
  const app = await appFor(t);
  app.jwt.sign = () => { throw new Error('private-signing-details'); };
  const response = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { login: user.login, senha: password } });
  error(response, 500, 'INTERNAL_ERROR');
  assert.doesNotMatch(response.body, /private-signing-details|stack|senhaHash/);
});
test('JWT rejects missing, malformed, expired, unsigned, alternative algorithms and invalid claims', async t => {
  const app = await appFor(t);
  for (const value of ['', 'Basic test', 'Bearer invalid', `Bearer ${token({}, 'none')}`, `Bearer ${token({}, 'HS384')}`, `Bearer ${token({}, 'HS512')}`, `Bearer ${token({}, 'RS256')}`,
    ...[{ exp: 1 }, { exp: null }, { exp: undefined }, { exp: '9999999999' }, { exp: 9999999999.1 }, { sub: 'bad' }, { sub: undefined }, { sub: '22222222-2222-4222-8222-222222222222' }, { role: 'gerente' }, { role: 'admin' }, { sub: null }, { role: null }, { role: undefined }].map(c => `Bearer ${token(c)}`), `Bearer ${token()}extra`]) {
    error(await app.inject({ url: '/api/auth/me', headers: { authorization: value } }), 401, 'UNAUTHORIZED');
  }
  error(await app.inject('/api/auth/me'), 401, 'UNAUTHORIZED');
  error(await app.inject('/api/produtos'), 401, 'UNAUTHORIZED');
});
test('proxy routes all segment prefixes preserving paths, query, authorization, JSON bodies and upstream errors', async t => {
  const seen: { service: string; path?: string; authorization?: string; internal?: string | string[]; body: string }[] = [];
  const urls: Environment = {};
  for (const [key, service] of [['CARDAPIO_URL', 'cardapio'], ['PEDIDOS_URL', 'pedidos'], ['COZINHA_URL', 'cozinha']]) {
    const target = await upstream(t, (req, res) => {
      let body = ''; req.on('data', chunk => { body += chunk; });
      req.on('end', () => {
        seen.push({ service, path: req.url, authorization: req.headers.authorization, internal: req.headers['x-internal-service-token'], body });
        res.writeHead(req.url?.includes('pendente') ? 503 : 201, { 'content-type': 'application/json' });
        res.end(JSON.stringify(req.url?.includes('pendente') ? { error: { code: 'DEPENDENCY_UNAVAILABLE', message: 'Pendente' }, loteId: 'lote', envioPendente: true } : { service }));
      });
    }); urls[key] = target.url;
  }
  const app = await appFor(t, urls); const authorization = `Bearer ${token()}`;
  for (const [path, service] of [['/api/produtos', 'cardapio'], ['/api/produtos/id?x=1&x=2&q=a%20b', 'cardapio'], ['/api/mesas', 'pedidos'], ['/api/pedidos/id/lotes?foo=bar', 'pedidos'], ['/api/cozinha/lotes', 'cozinha']]) {
    const response = await app.inject({ method: 'POST', url: path, headers: { authorization, 'X-Internal-Service-Token': 'never-forward' }, payload: { quantidade: 1 } });
    assert.equal(response.statusCode, 201); assert.deepEqual(response.json(), { service });
    assert.deepEqual(seen.at(-1), { service, path, authorization, internal: undefined, body: '{"quantidade":1}' });
  }
  const response = await app.inject({ url: '/api/pedidos/pendente', headers: { authorization } });
  assert.equal(response.statusCode, 503);
  assert.deepEqual(response.json(), { error: { code: 'DEPENDENCY_UNAVAILABLE', message: 'Pendente' }, loteId: 'lote', envioPendente: true });
});
test('upstream timeout and offline return safe dependency errors', async t => {
  const slow = await upstream(t, (_req, _res) => {});
  const offline = await upstream(t, (_req, res) => res.end());
  await new Promise<void>(resolve => offline.server.close(() => resolve()));
  const app = await appFor(t, { CARDAPIO_URL: slow.url, PEDIDOS_URL: offline.url, UPSTREAM_TIMEOUT_MS: '30' });
  for (const url of ['/api/produtos', '/api/pedidos']) error(await app.inject({ url, headers: { authorization: `Bearer ${token()}` } }), 503, 'DEPENDENCY_UNAVAILABLE');
});
test('reserved and unknown API paths never become SPA, and known routes reject wrong methods', async t => {
  const app = await appFor(t);
  for (const url of ['/interno', '/interno/lotes/123', '/api/produtosx', '/api/desconhecido', '/api', '/api/health', '/api/ready', '/api/cozinha/..%2f..%2fhealth', '/api/produtos/health', '/api/pedidos/ready', '/api/cozinha/interno/lotes']) error(await app.inject({ url, headers: { authorization: `Bearer ${token()}` } }), 404, 'NOT_FOUND');
  error(await app.inject('/api/%ZZ'), 400, 'VALIDATION_ERROR');
  error(await app.inject({ url: '/api/produtos/%E0%A4%A', headers: { authorization: `Bearer ${token()}` } }), 400, 'VALIDATION_ERROR');
  for (const [method, url] of [['POST', '/health'], ['POST', '/ready'], ['POST', '/config.json'], ['GET', '/api/auth/login'], ['POST', '/api/auth/me']] as const) error(await app.inject({ method, url }), 405, 'METHOD_NOT_ALLOWED');
});
test('static serving, cache headers and restricted SPA fallback', async t => {
  const root = await mkdtemp(fileURLToPath(new URL('../../node_modules/.gateway-static-', import.meta.url)));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(`${root}/assets`); await writeFile(`${root}/index.html`, '<!doctype html><title>Gateway SPA</title>');
  await writeFile(`${root}/assets/app.js`, 'console.log("app")');
  await writeFile(`${root}/favicon.ico`, 'icon');
  const app = await appFor(t, { FRONTEND_DIST_DIR: root });
  for (const url of ['/', '/index.html', '/garcom', '/cozinha', '/gerente', '/apiary', '/healthcare', '/garcom?x=1']) {
    const response = await app.inject(url); assert.equal(response.statusCode, 200, url);
    assert.match(response.body, /Gateway SPA/); assert.equal(response.headers['cache-control'], 'no-store');
  }
  const asset = await app.inject('/assets/app.js'); assert.equal(asset.statusCode, 200);
  assert.equal(asset.headers['cache-control'], 'public, max-age=31536000, immutable');
  assert.equal((await app.inject('/favicon.ico')).body, 'icon');
  for (const url of ['/missing.js', '/missing.png', '/assets/nao-existe.js', '/assets/missing', '/api/unknown', '/interno/test', '/socket.io/test', '/health/test', '/ready/test', '/config.json/test']) error(await app.inject(url), 404, 'NOT_FOUND');
  error(await app.inject({ method: 'GET', url: '/pagina-inexistente', headers: { accept: 'application/json' } }), 404, 'NOT_FOUND');
  error(await app.inject({ method: 'POST', url: '/garcom' }), 404, 'NOT_FOUND');
  error(await app.inject({ method: 'POST', url: '/index.html' }), 405, 'METHOD_NOT_ALLOWED');
});
