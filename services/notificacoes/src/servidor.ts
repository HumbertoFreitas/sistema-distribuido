import Fastify, { LogController } from "fastify";
import fastifyJwt from "@fastify/jwt";
import { connect } from "amqplib";
import type { Channel, ChannelModel } from "amqplib";
import { setTimeout as esperar } from "node:timers/promises";
import { Server } from "socket.io";
import { Ajv } from "ajv";
import formatos from "ajv-formats";
import type { Configuracao } from "./config.js";
import { lerEvento, schemaPronto, uuidPattern } from "./evento.js";

const EXCHANGE = "restaurante.eventos";
const bindings = {
  "cozinha.pedidos": ["pedido.criado"],
  "pedidos.status": ["pedido.em_preparacao", "pedido.pronto", "pedido.itens_atualizados"],
  "notificacoes.prontos": ["pedido.pronto"],
};

export async function criarServidor(config: Configuracao) {
  const app = Fastify({
    logger: { level: "info", base: undefined },
    logController: new LogController({ disableRequestLogging: true }),
    ajv: { customOptions: { coerceTypes: false, useDefaults: false, removeAdditional: false } },
  });
  await app.register(fastifyJwt, { secret: config.jwtSecret, verify: { algorithms: ["HS256"] } });
  const ajv = new Ajv({ coerceTypes: false, removeAdditional: false });
  formatos.default(ajv);
  const validar = ajv.compile(schemaPronto);
  const io = new Server(app.server, {
    path: "/socket.io", transports: ["websocket"],
    cors: { origin: config.allowedOrigin },
    allowRequest: (req, callback) => callback(null, req.headers.origin === config.allowedOrigin),
  });
  io.use((socket, next) => {
    try {
      const token: unknown = socket.handshake.auth.token;
      if (typeof token !== "string") throw new Error();
      const claims = app.jwt.verify<{ sub: unknown; role: unknown; exp: unknown }>(token);
      if (typeof claims.sub !== "string" || !new RegExp(uuidPattern).test(claims.sub) ||
          claims.role !== "garcom" || typeof claims.exp !== "number" ||
          !Number.isFinite(claims.exp) || claims.exp <= Date.now() / 1000) throw new Error();
      socket.data.garcomId = claims.sub;
      socket.data.exp = claims.exp;
      next();
    } catch {
      const error = new Error("Autenticação inválida ou expirada.") as Error & { data: object };
      error.data = { code: "UNAUTHORIZED" };
      next(error);
    }
  });
  io.on("connection", socket => {
    void socket.join(`garcom:${socket.data.garcomId}`);
    let timer: ReturnType<typeof setTimeout>;
    const expirar = () => {
      const restante = socket.data.exp * 1000 - Date.now();
      if (restante <= 0) socket.disconnect(true);
      else timer = setTimeout(expirar, Math.min(restante, 2147483647));
    };
    expirar();
    socket.on("disconnect", () => clearTimeout(timer));
  });

  let pronto = false;
  let encerrando = false;
  let conexao: ChannelModel | undefined;
  const parada = new AbortController();
  const consumir = async () => {
    while (!encerrando) {
      let atual: ChannelModel | undefined;
      let channel: Channel | undefined;
      try {
        atual = await connect(config.amqpUrl, { timeout: 5000 });
        conexao = atual;
        let fechar!: () => void;
        const fechado = new Promise<void>(resolve => { fechar = resolve; });
        atual.on("error", () => { pronto = false; });
        atual.on("close", () => { pronto = false; fechar(); });
        if (encerrando) break;
        channel = await atual.createChannel();
        channel.on("error", () => { pronto = false; });
        channel.on("close", () => { pronto = false; fechar(); });
        await channel.assertExchange(EXCHANGE, "topic", { durable: true });
        for (const [fila, chaves] of Object.entries(bindings)) {
          await channel.assertQueue(fila, { durable: true });
          for (const chave of chaves) await channel.bindQueue(fila, EXCHANGE, chave);
        }
        await channel.prefetch(1);
        const consumidor = channel;
        await consumidor.consume("notificacoes.prontos", mensagem => {
          if (!mensagem) { pronto = false; fechar(); return; }
          const evento = lerEvento(mensagem.content, data => Boolean(validar(data)));
          if (!evento || mensagem.fields.routingKey !== evento.tipo) {
            consumidor.reject(mensagem, false);
            console.warn("notificacoes: mensagem inválida rejeitada");
            return;
          }
          try {
            const sala = `garcom:${evento.garcomId}`;
            for (const id of io.sockets.adapter.rooms.get(sala) ?? []) {
              const socket = io.sockets.sockets.get(id);
              if (socket && socket.data.exp <= Date.now() / 1000) socket.disconnect(true);
            }
            io.to(sala).emit("pedido.pronto", {
              eventId: evento.eventId, pedidoId: evento.pedidoId, loteId: evento.loteId,
              mesaNumero: evento.mesaNumero, status: "pronto",
            });
            // Emissão aos sockets ativos não comprova recebimento nem replay offline.
            app.log.info({ acao: "socket_emitido", pedidoId: evento.pedidoId,
              loteId: evento.loteId, eventId: evento.eventId, tipo: evento.tipo,
              versao: evento.versao }, "tentativa de alerta");
            consumidor.ack(mensagem);
          } catch {
            pronto = false;
            fechar(); // Fechar conexão reencaminha não confirmadas após espera.
          }
        }, { noAck: false });
        pronto = true;
        await fechado;
      } catch {
        // Erros de drivers podem conter DSNs. Não registrar seu texto ou objeto.
        if (!encerrando) console.warn("notificacoes: consumidor indisponível; nova tentativa em 2 s");
      } finally {
        pronto = false;
        conexao = undefined;
        await atual?.close().catch(() => undefined);
      }
      if (!encerrando) await esperar(2000, undefined, { signal: parada.signal }).catch(() => undefined);
    }
  };
  let trabalho: Promise<void> | undefined;
  app.addHook("onReady", () => { trabalho = consumir(); });
  app.addHook("preClose", async () => {
    encerrando = true;
    parada.abort();
    io.disconnectSockets(true);
    await conexao?.close().catch(() => undefined);
    await trabalho;
  });
  app.addHook("onClose", (_app, done) => { io.close(() => done()); });
  app.get("/health", () => ({ status: "ok" }));
  app.get("/ready", (_request, reply) => reply.code(pronto ? 200 : 503).send({ status: pronto ? "ok" : "not_ready" }));
  app.setNotFoundHandler((request, reply) => {
    const path = request.url.split("?")[0];
    if (path === "/health" || path === "/ready") {
      return reply.header("Allow", "GET, HEAD").code(405).send({ error: {
        code: "METHOD_NOT_ALLOWED", message: "Método não permitido.",
      } });
    }
    return reply.code(404).send({ error: { code: "NOT_FOUND", message: "Rota não encontrada." } });
  });
  app.setErrorHandler((error, _request, reply) => {
    // Erros de parse/tamanho/tipo do framework são entradas inválidas, não falhas internas.
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 400 || status === 413 || status === 415) {
      return reply.code(400).send({ error: { code: "VALIDATION_ERROR", message: "Corpo da requisição inválido." } });
    }
    return reply.code(500).send({ error: { code: "INTERNAL_ERROR", message: "Erro interno." } });
  });
  return { app, io };
}
