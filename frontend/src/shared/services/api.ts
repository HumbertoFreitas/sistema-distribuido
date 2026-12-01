import axios from "axios";
import type { AxiosRequestConfig } from "axios";
import type { ApiError } from "../types/api";
import { invalidateSession, readAuthSnapshot } from "./sessionStore";

const client = axios.create({ baseURL: "/", timeout: 10_000 });

export function normalizeApiError(value: unknown): ApiError {
  if (axios.isCancel(value) || (axios.isAxiosError(value) && value.code === "ERR_CANCELED")) {
    return { status: null, code: "CANCELED", message: "Requisição cancelada." };
  }
  if (axios.isAxiosError(value)) {
    if (value.response) {
      const body: unknown = value.response.data;
      const error = typeof body === "object" && body !== null && "error" in body ? body.error : null;
      if (typeof error === "object" && error !== null) {
        const { code, message, ...details } = error as Record<string, unknown>;
        return {
          status: value.response.status,
          code: typeof code === "string" ? code : "HTTP_ERROR",
          message: typeof message === "string" ? message : "Não foi possível concluir a requisição.",
          ...(Object.keys(details).length ? { details } : {}),
        };
      }
      return { status: value.response.status, code: "HTTP_ERROR", message: "Não foi possível concluir a requisição." };
    }
    if (value.code === "ECONNABORTED" || value.code === "ETIMEDOUT") {
      return { status: null, code: "TIMEOUT", message: "O tempo de espera da requisição terminou." };
    }
  }
  return { status: null, code: "NETWORK_ERROR", message: "Não foi possível conectar ao servidor." };
}

function validatePath(path: string): string {
  let decoded = path;
  // Inspect encoded separators/traversal as well as the original path.
  try {
    for (let i = 0; i < path.length; i++) {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    }
  } catch {
    throw { status: null, code: "VALIDATION_ERROR", message: "Caminho de API inválido." } satisfies ApiError;
  }
  if (![path, decoded].every(value => value.startsWith("/api/") &&
    !value.includes("..") && !value.includes("\\") && !value.includes("//") && !value.includes("#"))) {
    throw { status: null, code: "VALIDATION_ERROR", message: "Use um caminho relativo /api/ válido." } satisfies ApiError;
  }
  return decoded;
}

export async function api<T>(
  path: string,
  options?: Pick<AxiosRequestConfig, "method" | "data" | "params" | "signal" | "timeout">,
): Promise<T | null> {
  const normalizedPath = validatePath(path);
  const isLogin = new URL(normalizedPath, "http://api.local").pathname.replace(/\/$/, "") === "/api/auth/login";
  const snapshot = isLogin ? null : readAuthSnapshot();
  try {
    const response = await client.request<T>({
      url: path,
      method: options?.method,
      data: options?.data,
      params: options?.params,
      signal: options?.signal,
      timeout: options?.timeout ?? 10_000,
      headers: snapshot ? { Authorization: `Bearer ${snapshot.token}` } : {},
    });
    return response.status === 204 ? null : response.data;
  } catch (cause) {
    const error = normalizeApiError(cause);
    if (error.status === 401 && snapshot) invalidateSession(snapshot.token, snapshot.generation);
    throw error;
  }
}
