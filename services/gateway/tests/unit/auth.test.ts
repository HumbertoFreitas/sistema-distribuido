import { test } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { parseUsers } from '../../src/auth/users.js';
import { loadConfig } from '../../src/config.js';
const user = { id: '11111111-1111-4111-8111-111111111111', login: 'garcom', senhaHash: await bcrypt.hash(' secret ', 4), role: 'garcom' };
test('AUTH_USERS_JSON validates schema, normalized unique logins, IDs, roles and bcrypt hashes', () => {
  assert.equal(parseUsers(JSON.stringify([{ ...user, login: ' garcom ' }]))[0].login, 'garcom');
  for (const variant of ['2a', '2b', '2y']) assert.equal(parseUsers(JSON.stringify([{ ...user, senhaHash: user.senhaHash.replace('$2b$', `$${variant}$`) }])).length, 1);
  for (const invalid of [undefined, '', '{', 'null', '{}', '[]', '[null]', '[[]]', JSON.stringify([{ ...user, id: 'bad' }]),
    JSON.stringify([{ ...user, login: '  ' }]), JSON.stringify([{ ...user, login: 1 }]),
    JSON.stringify([{ ...user, role: 'admin' }]), JSON.stringify([{ ...user, senhaHash: 'plaintext' }]),
    JSON.stringify([{ ...user, senhaHash: user.senhaHash.replace('$04$', '$99$') }]),
    JSON.stringify([user, { ...user, id: '22222222-2222-4222-8222-222222222222', login: ' garcom ' }]),
    JSON.stringify([user, { ...user, login: 'other' }]),
  ]) assert.throws(() => parseUsers(invalid), `accepted ${invalid}`);
});
test('configuration defaults and readiness are isolated from process.env', () => {
  const original = process.env.JWT_SECRET;
  const env = { JWT_SECRET: 'test-secret', AUTH_USERS_JSON: JSON.stringify([user]) };
  const config = loadConfig(env);
  assert.equal(config.authReady, true);
  assert.equal(config.port, 8080);
  assert.equal(config.host, '0.0.0.0');
  assert.equal(config.jwtExpiresIn, '8h');
  assert.equal(config.upstreamTimeoutMs, 10000);
  assert.equal(config.cardapioUrl, 'http://cardapio:8000');
  assert.match(config.frontendDistDir.replaceAll('\\', '/'), /\/frontend\/dist$/);
  for (const invalid of [{}, { ...env, JWT_SECRET: '' }, { ...env, JWT_SECRET: '  ' }, { ...env, AUTH_USERS_JSON: '{}' }, { ...env, JWT_EXPIRES_IN: 'oops' }]) assert.equal(loadConfig(invalid).authReady, false);
  assert.equal(process.env.JWT_SECRET, original);
});
