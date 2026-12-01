import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { parseUsers, type AuthUser } from './auth/users.js';
export type Environment = Record<string, string | undefined>;
function positive(raw: string | undefined, fallback: number, max = Number.MAX_SAFE_INTEGER): number {
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 && n <= max ? n : fallback;
}
export function loadConfig(env: Environment = process.env) {
  let users: AuthUser[] = [];
  try { users = parseUsers(env.AUTH_USERS_JSON); } catch { /* Readiness reports invalid configuration. */ }
  const jwtSecret = env.JWT_SECRET?.trim() ? env.JWT_SECRET : undefined;
  const jwtExpiresIn = env.JWT_EXPIRES_IN ?? '8h';
  const durationValid = /^(?:\d+(?:\.\d+)?)(?:ms|s|m|h|d|w|y)?$/.test(jwtExpiresIn) && parseFloat(jwtExpiresIn) > 0;
  return {
    port: positive(env.PORT, 8080, 65535), host: env.HOST ?? '0.0.0.0',
    jwtSecret, jwtExpiresIn, users, authReady: !!jwtSecret && users.length > 0 && durationValid,
    cardapioUrl: env.CARDAPIO_URL ?? 'http://cardapio:8000',
    pedidosUrl: env.PEDIDOS_URL ?? 'http://pedidos:8000',
    cozinhaUrl: env.COZINHA_URL ?? 'http://cozinha:8000',
    socketPublicUrl: env.SOCKET_PUBLIC_URL ?? 'http://localhost:3001',
    frontendDistDir: resolve(env.FRONTEND_DIST_DIR ?? fileURLToPath(new URL('../../../frontend/dist', import.meta.url))),
    upstreamTimeoutMs: positive(env.UPSTREAM_TIMEOUT_MS, 10000),
  };
}
export type Config = ReturnType<typeof loadConfig>;
