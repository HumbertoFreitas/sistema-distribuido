import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import type { ApiError } from "../types/api";
import { isApiError } from "../types/api";
import type { Sessao } from "../types/auth";
import { api } from "../services/api";
import { getSession, login, logout, subscribeSession, updateSessionUser } from "../services/auth";
import { isActiveToken, readAuthSnapshot } from "../services/sessionStore";

type AuthValue = {
  session: Sessao | null;
  loading: boolean;
  error: ApiError | null;
  retrySession: () => Promise<void>;
  login: (login: string, senha: string) => Promise<Sessao>;
  logout: () => void;
};
const AuthContext = createContext<AuthValue | null>(null);

function expiration(token: string): number | null {
  try {
    const segment = token.split(".")[1];
    if (!segment) return null;
    const base64 = segment.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")), char => char.charCodeAt(0));
    const payload: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof payload !== "object" || payload === null || !("exp" in payload) ||
      typeof payload.exp !== "number" || !Number.isFinite(payload.exp) || !Number.isFinite(payload.exp * 1000)) return null;
    return payload.exp * 1000;
  } catch { return null; }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Sessao | null>(null);
  const [storedSession, setStoredSession] = useState(getSession);
  const [loading, setLoading] = useState(() => getSession() !== null);
  const [error, setError] = useState<ApiError | null>(null);
  const mounted = useRef(false);
  const generation = useRef(0);
  const request = useRef<AbortController | null>(null);
  const cancelValidation = useCallback(() => {
    ++generation.current;
    request.current?.abort();
  }, []);

  const retrySession = useCallback(async (): Promise<void> => {
    request.current?.abort();
    const id = ++generation.current;
    const saved = getSession();
    const snapshot = readAuthSnapshot();
    if (!mounted.current) return;
    setSession(null);
    setError(null);
    if (!saved || !snapshot) { setLoading(false); return; }
    const expiresAt = expiration(saved.token);
    if (expiresAt === null || expiresAt <= Date.now()) { logout(); return; }
    setLoading(true);
    const controller = new AbortController();
    request.current = controller;
    try {
      const usuario = await api<unknown>("/api/auth/me", { signal: controller.signal });
      if (!mounted.current || id !== generation.current || controller.signal.aborted || !isActiveToken(snapshot.token, snapshot.generation)) return;
      // The store notification publishes only the user validated by the server.
      updateSessionUser(snapshot.token, usuario, snapshot.generation);
    } catch (cause) {
      if (!mounted.current || id !== generation.current || controller.signal.aborted || !isActiveToken(snapshot.token, snapshot.generation)) return;
      const failure: ApiError = isApiError(cause) ? cause : {
        status: null, code: "SESSION_UNAVAILABLE", message: "Não foi possível verificar sua sessão.",
      };
      if (failure.code === "CANCELED") return;
      if (failure.status === 401) { logout(); return; }
      setError(failure);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    const unsubscribe = subscribeSession(() => {
      ++generation.current;
      request.current?.abort();
      const next = getSession();
      if (next) {
        const expiresAt = expiration(next.token);
        if (expiresAt === null || expiresAt <= Date.now()) { logout(); return; }
      }
      setStoredSession(next);
      setSession(next);
      setLoading(false);
      setError(null);
    });
    // Defer the initial synchronization so StrictMode cleanup cancels its setup.
    queueMicrotask(() => { if (active) void retrySession(); });
    return () => {
      active = false;
      mounted.current = false;
      cancelValidation();
      unsubscribe();
    };
  }, [retrySession, cancelValidation]);

  useEffect(() => {
    if (!storedSession) return;
    const snapshot = readAuthSnapshot();
    if (!snapshot) return;
    const expiresAt = expiration(snapshot.token);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if (!isActiveToken(snapshot.token, snapshot.generation)) return;
      const remaining = expiresAt === null ? 0 : expiresAt - Date.now();
      if (remaining <= 0) { logout(); return; }
      timer = setTimeout(schedule, Math.min(remaining, 2_147_483_647));
    };
    schedule();
    return () => { if (timer !== undefined) clearTimeout(timer); };
  }, [storedSession]);

  return <AuthContext.Provider value={{ session, loading, error, retrySession, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth deve ser usado dentro de AuthProvider.");
  return context;
}
