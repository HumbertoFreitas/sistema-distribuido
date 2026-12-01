import type { ApiError } from "../types/api";
import type { Sessao } from "../types/auth";
import { api } from "./api";
import { isActiveToken, isSessao, isUsuario, readSession, writeSession } from "./sessionStore";

export { subscribeSession } from "./sessionStore";
export function getSession(): Sessao | null { return readSession(); }
export function logout(): void { writeSession(null); }

export async function login(login: string, senha: string): Promise<Sessao> {
  const username = login.trim();
  if (!username) throw { status: null, code: "VALIDATION_ERROR", message: "Informe seu usuário." } satisfies ApiError;
  const session = await api<unknown>("/api/auth/login", { method: "POST", data: { login: username, senha } });
  if (!isSessao(session)) {
    throw { status: null, code: "INVALID_RESPONSE", message: "O servidor retornou uma sessão inválida." } satisfies ApiError;
  }
  writeSession(session);
  return session;
}

export function updateSessionUser(token: string, usuario: unknown, generation?: number): Sessao | null {
  if (!isUsuario(usuario)) {
    throw { status: null, code: "INVALID_RESPONSE", message: "O servidor retornou um usuário inválido." } satisfies ApiError;
  }
  if (!isActiveToken(token, generation)) return null;
  const session: Sessao = { token, usuario };
  writeSession(session, { preserveGeneration: true });
  return session;
}
