import axios from "axios";
import type { ApiError } from "../types/api";
import type { PublicConfig } from "../types/domain";
import { normalizeApiError } from "./api";

const publicClient = axios.create({ baseURL: "/", timeout: 10_000 });
let cached: PublicConfig | undefined;
let pending: Promise<PublicConfig> | undefined;

export function getPublicConfig(): Promise<PublicConfig> {
  if (cached) return Promise.resolve(cached);
  if (pending) return pending;
  pending = publicClient.get<unknown>("/config.json").then(response => {
    const data = response.data;
    if (typeof data !== "object" || data === null || !("socketUrl" in data) || typeof data.socketUrl !== "string") {
      throw new Error("Missing socket URL");
    }
    const url = new URL(data.socketUrl);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("Invalid socket URL");
    cached = { socketUrl: url.href };
    return cached;
  }, cause => { throw normalizeApiError(cause); }).catch((cause: unknown) => {
    if (cause instanceof Error) {
      throw { status: null, code: "CONFIG_UNAVAILABLE", message: "Alertas indisponíveis: configuração de conexão inválida. Tente novamente." } satisfies ApiError;
    }
    throw cause;
  }).finally(() => { pending = undefined; });
  return pending;
}

export function retryPublicConfig(): Promise<PublicConfig> {
  cached = undefined;
  return getPublicConfig();
}
