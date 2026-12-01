import type { Sessao, Usuario } from "../types/auth";

const STORAGE_KEY = "sabor-arte.session";
const listeners = new Set<() => void>();

export function isUsuario(value: unknown): value is Usuario {
  if (typeof value !== "object" || value === null) return false;
  return "id" in value && typeof value.id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.id) &&
    "login" in value && typeof value.login === "string" && value.login.trim().length > 0 &&
    "role" in value && typeof value.role === "string" && ["garcom", "cozinha", "gerente"].includes(value.role);
}

export function isSessao(value: unknown): value is Sessao {
  return typeof value === "object" && value !== null &&
    "token" in value && typeof value.token === "string" && value.token.trim().length > 0 &&
    "usuario" in value && isUsuario(value.usuario);
}

function readStoredSession(): Sessao | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (isSessao(value)) return value;
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* Storage is unavailable. */ }
  }
  return null;
}

let currentSession = readStoredSession();
let sessionGeneration = 0;

export type AuthSnapshot = { token: string; generation: number };

export function readSession(): Sessao | null { return currentSession; }

export function readAuthSnapshot(): AuthSnapshot | null {
  return currentSession ? { token: currentSession.token, generation: sessionGeneration } : null;
}

export function writeSession(session: Sessao | null, options?: { preserveGeneration?: boolean }): void {
  if (!options?.preserveGeneration) sessionGeneration++;
  currentSession = session;
  try {
    if (session) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch { /* Keep the active session usable when storage is unavailable. */ }
  for (const listener of listeners) listener();
}

export function subscribeSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function isActiveToken(token: string, generation?: number): boolean {
  if (currentSession?.token !== token) return false;
  return generation === undefined || sessionGeneration === generation;
}

export function invalidateSession(token: string, generation?: number): void {
  if (isActiveToken(token, generation)) writeSession(null);
}
