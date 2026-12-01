import { io } from "socket.io-client";
import type { AlertaPronto } from "../types/alertas.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function alertaValido(payload: unknown): payload is AlertaPronto {
  if (!payload || typeof payload !== "object") return false;
  const p = payload as Record<string, unknown>;
  return Object.keys(p).length === 5 && p.status === "pronto" &&
    [p.eventId, p.pedidoId, p.loteId].every(id => typeof id === "string" && uuid.test(id)) &&
    typeof p.mesaNumero === "number" && Number.isInteger(p.mesaNumero) &&
    p.mesaNumero > 0 && p.mesaNumero <= 2147483647;
}

function expiracao(token: string): number | null {
  try {
    const parte = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload: unknown = JSON.parse(atob(parte));
    const exp = (payload as { exp?: unknown })?.exp;
    return typeof exp === "number" && Number.isFinite(exp) ? exp * 1000 : null;
  } catch {
    return null;
  }
}

export function iniciarAlertas(
  socketUrl: string,
  token: string,
  onPronto: (payload: AlertaPronto) => void,
  onReconectar: () => void,
): () => void {
  // A leitura local apenas limita retries; autenticação e assinatura são do servidor.
  const expiraEm = expiracao(token);
  if (expiraEm === null || expiraEm <= Date.now()) return () => {};
  const socket = io(socketUrl, {
    path: "/socket.io", transports: ["websocket"], auth: { token },
    autoConnect: false, forceNew: true,
  });
  const vistos = new Set<string>();
  let encerrado = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const encerrar = () => {
    if (encerrado) return;
    encerrado = true;
    clearTimeout(timer);
    socket.removeAllListeners();
    socket.disconnect();
    vistos.clear();
  };
  const verificarExpiracao = () => {
    const restante = expiraEm - Date.now();
    if (restante <= 0) encerrar();
    else timer = setTimeout(verificarExpiracao, Math.min(restante, 2147483647));
  };
  socket.on("connect", () => {
    if (Date.now() >= expiraEm) encerrar();
    else onReconectar();
  });
  socket.on("pedido.pronto", (payload: unknown) => {
    if (encerrado || Date.now() >= expiraEm || !alertaValido(payload) || vistos.has(payload.eventId)) return;
    vistos.add(payload.eventId);
    onPronto(payload);
  });
  socket.on("connect_error", (erro: Error & { data?: { code?: string } }) => {
    if (erro.data?.code === "UNAUTHORIZED" || erro.data?.code === "ACCESS_DENIED") encerrar();
  });
  verificarExpiracao();
  socket.connect();
  return encerrar;
}
