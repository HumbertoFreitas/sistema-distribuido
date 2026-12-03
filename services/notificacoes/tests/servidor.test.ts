import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as esperar } from "node:timers/promises";
import { test } from "node:test";
import { connect } from "amqplib";
import { io, type Socket } from "socket.io-client";
import { criarServidor } from "../src/servidor.js";

const amqpUrl = process.env.NOTIFICACOES_TEST_AMQP_URL;
const allowedOrigin = "http://localhost:8080";
const jwtSecret = "segredo-ficticio-exclusivo-testes-p2-com-64-bytes-de-comprimento-fixo";

async function aguardar(condicao: () => boolean | Promise<boolean>, limite = 7000) {
  const fim = Date.now() + limite;
  while (Date.now() < fim) {
    if (await condicao()) return;
    await esperar(30);
  }
  throw new Error("Condição não atendida no limite de teste.");
}

test("Socket.IO e RabbitMQ reais de Notificações", { skip: !amqpUrl }, async t => {
  const { app } = await criarServidor({ amqpUrl: amqpUrl!, jwtSecret, allowedOrigin });
  const logs: unknown[] = [];
  t.mock.method(app.log, "info", (campos: unknown) => { logs.push(campos); });
  const clientes: Socket[] = [];
  let fecharBroker: (() => Promise<void>) | undefined;
  t.after(async () => {
    for (const cliente of clientes) cliente.disconnect();
    await app.close();
    await fecharBroker?.();
  });
  const address = await app.listen({ host: "127.0.0.1", port: 0 });
  await aguardar(async () => (await app.inject("/ready")).statusCode === 200);
  const conn = await connect(amqpUrl!, { timeout: 5000 });
  const channel = await conn.createConfirmChannel();
  conn.on("error", () => undefined);
  channel.on("error", () => undefined);
  fecharBroker = async () => { await channel.close(); await conn.close(); };
  await channel.purgeQueue("notificacoes.prontos");
  const a = randomUUID(), b = randomUUID();
  const token = (sub: string = a, role = "garcom", exp = Math.floor(Date.now() / 1000) + 600) =>
    app.jwt.sign({ sub, role, exp });
  const abrir = (jwt: string, origin: string | null = allowedOrigin) => {
    const cliente = io(address, {
      transports: ["websocket"], auth: { token: jwt, sala: `garcom:${b}` },
      extraHeaders: origin === null ? {} : { Origin: origin },
      reconnection: false, timeout: 2000, autoConnect: false,
    });
    clientes.push(cliente);
    return new Promise<Socket>((resolve, reject) => {
      cliente.once("connect", () => resolve(cliente));
      cliente.once("connect_error", reject);
      cliente.connect();
    });
  };
  const evento = (garcomId = a) => ({
    eventId: randomUUID(), tipo: "pedido.pronto", ocorridoEm: new Date().toISOString(),
    pedidoId: randomUUID(), loteId: randomUUID(), mesaNumero: 1, garcomId,
    versao: 2, status: "pronto", criadoEm: new Date().toISOString(),
    itens: [{ id: randomUUID(), nomeProduto: "Arroz", quantidade: 1, removido: false }],
  });
  const publicar = async (payload: unknown) => {
    channel.publish("restaurante.eventos", "pedido.pronto", Buffer.from(JSON.stringify(payload)),
      { persistent: true, mandatory: true, contentType: "application/json" });
    await channel.waitForConfirms();
  };

  await t.test("origem, assinatura, algoritmo, perfil e claims obrigatórios", async () => {
    assert.equal((await app.inject("/health")).statusCode, 200);
    for (const jwt of ["invalido", token(a, "cozinha"), token(a, "gerente"), token(a, "garcom", 1),
      app.jwt.sign({ sub: a, role: "garcom" }), app.jwt.sign({ sub: a, exp: Math.floor(Date.now() / 1000) + 600 }),
      token("nao-uuid"), app.jwt.sign({ sub: a, role: "garcom", exp: Math.floor(Date.now() / 1000) + 600 }, { algorithm: "HS384" })]) {
      await assert.rejects(abrir(jwt));
    }
    await assert.rejects(abrir(token(), "http://origem-indevida.invalid"));
    await assert.rejects(abrir(token(), null));
  });

  await t.test("somente garçom responsável recebe; sala enviada pelo cliente não altera identidade", async () => {
    const clienteA = await abrir(token());
    const clienteB = await abrir(token(b));
    const recebidosA: unknown[] = [], recebidosB: unknown[] = [];
    clienteA.on("pedido.pronto", payload => recebidosA.push(payload));
    clienteB.on("pedido.pronto", payload => recebidosB.push(payload));
    clienteB.emit("join", `garcom:${a}`);
    const pronto = evento();
    await publicar(pronto);
    await aguardar(() => recebidosA.length === 1);
    assert.deepEqual(recebidosA[0], {
      eventId: pronto.eventId, pedidoId: pronto.pedidoId, loteId: pronto.loteId,
      mesaNumero: 1, status: "pronto",
    });
    await publicar(pronto);
    await aguardar(() => recebidosA.length === 2);
    assert.equal(recebidosB.length, 0);
    assert.deepEqual(recebidosA[0], recebidosA[1]);
    assert.deepEqual(logs.filter(entry => typeof entry === "object" && entry !== null &&
      "eventId" in entry && entry.eventId === pronto.eventId), [
      { acao: "socket_emitido", pedidoId: pronto.pedidoId, loteId: pronto.loteId,
        eventId: pronto.eventId, tipo: pronto.tipo, versao: pronto.versao },
      { acao: "socket_emitido", pedidoId: pronto.pedidoId, loteId: pronto.loteId,
        eventId: pronto.eventId, tipo: pronto.tipo, versao: pronto.versao },
    ]);
    clienteA.disconnect(); clienteB.disconnect();
  });

  await t.test("sessão ativa é desconectada ao expirar", async () => {
    const cliente = await abrir(token(a, "garcom", Math.floor(Date.now() / 1000) + 2));
    await aguardar(() => !cliente.connected, 3500);
  });

  await t.test("mensagens inválidas são rejeitadas sem impedir as seguintes", async () => {
    const cliente = await abrir(token());
    const recebidos: unknown[] = [];
    cliente.on("pedido.pronto", payload => recebidos.push(payload));
    await publicar({ ...evento(), extra: true });
    const invalido = evento();
    await publicar({ ...invalido, itens: [invalido.itens[0], invalido.itens[0]] });
    await publicar({ ...invalido, itens: [{ ...invalido.itens[0], removido: true }] });
    await publicar({ ...evento(), mesaNumero: true });
    await publicar(evento());
    await aguardar(() => recebidos.length === 1);
    await aguardar(async () => (await channel.checkQueue("notificacoes.prontos")).messageCount === 0);
    cliente.disconnect();
  });

  await t.test("offline recebe ACK sem reprodução do alerta na reconexão", async () => {
    await publicar(evento());
    await aguardar(async () => (await channel.checkQueue("notificacoes.prontos")).messageCount === 0);
    const cliente = await abrir(token());
    const recebidos: { eventId: string }[] = [];
    cliente.on("pedido.pronto", payload => recebidos.push(payload));
    const novo = evento();
    await publicar(novo);
    await aguardar(() => recebidos.length >= 1);
    assert.deepEqual(recebidos.map(e => e.eventId), [novo.eventId]);
    cliente.disconnect();
  });
});

test("broker indisponível mantém health e readiness informa indisponibilidade", async t => {
  const { app } = await criarServidor({ amqpUrl: "amqp://teste:teste@127.0.0.1:1/%2F", jwtSecret, allowedOrigin });
  t.after(() => app.close());
  await app.listen({ host: "127.0.0.1", port: 0 });
  assert.deepEqual((await app.inject("/health")).json(), { status: "ok" });
  const ready = await app.inject("/ready");
  assert.equal(ready.statusCode, 503);
  assert.deepEqual(ready.json(), { status: "not_ready" });
});
