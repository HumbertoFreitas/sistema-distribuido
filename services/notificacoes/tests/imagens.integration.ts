import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { setTimeout as esperar } from "node:timers/promises";
import Fastify from "fastify";
import fastifyJwt from "@fastify/jwt";
import { connect } from "amqplib";
import { io } from "socket.io-client";

const httpUrl = process.env.P2_IMAGES_HTTP_URL;
const socketUrl = process.env.P2_IMAGES_SOCKET_URL;
const amqpUrl = process.env.NOTIFICACOES_TEST_AMQP_URL;
const secret = process.env.P2_IMAGES_JWT_SECRET;

test("imagens P2: pedido.criado → cozinha REST → pedido.pronto → garçom correto", {
  skip: !(httpUrl && socketUrl && amqpUrl && secret),
}, async t => {
  // Fixture assina tokens e produz contrato; não substitui Gateway/Pedidos na demonstração.
  const assinador = Fastify();
  await assinador.register(fastifyJwt, { secret: secret! });
  t.after(() => assinador.close());
  const garcomId = randomUUID();
  const jwt = (sub: string, role: string) => assinador.jwt.sign({ sub, role, exp: Math.floor(Date.now() / 1000) + 300 });
  const tokenCozinha = jwt(randomUUID(), "cozinha");
  const clientes = [garcomId, randomUUID()].map(sub => io(socketUrl!, {
    auth: { token: jwt(sub, "garcom") }, transports: ["websocket"],
    extraHeaders: { Origin: "http://localhost:8080" }, reconnection: false, autoConnect: false,
  }));
  t.after(() => { for (const cliente of clientes) cliente.disconnect(); });
  const alertas: { eventId: string; loteId: string }[][] = [[], []];
  await Promise.all(clientes.map((cliente, i) => new Promise<void>((resolve, reject) => {
    cliente.on("pedido.pronto", payload => alertas[i].push(payload));
    cliente.once("connect", resolve);
    cliente.once("connect_error", reject);
    cliente.connect();
  })));
  const conn = await connect(amqpUrl!, { timeout: 5000 });
  t.after(() => conn.close());
  const channel = await conn.createConfirmChannel();
  const evento = {
    eventId: randomUUID(), tipo: "pedido.criado", ocorridoEm: new Date().toISOString(),
    pedidoId: randomUUID(), loteId: randomUUID(), mesaNumero: 7, garcomId,
    versao: 0, status: "aguardando_preparacao", criadoEm: new Date().toISOString(),
    itens: [{ id: randomUUID(), nomeProduto: "Arroz de teste", quantidade: 1, removido: false }],
  };
  channel.publish("restaurante.eventos", "pedido.criado", Buffer.from(JSON.stringify(evento)), { persistent: true, mandatory: true });
  await channel.waitForConfirms();
  const consultar = async () => {
    const response = await fetch(httpUrl + "/api/cozinha/lotes", { headers: { Authorization: `Bearer ${tokenCozinha}` } });
    assert.equal(response.status, 200);
    return await response.json() as { loteId: string; status: string }[];
  };
  const limite = Date.now() + 10000;
  while (!(await consultar()).some(lote => lote.loteId === evento.loteId)) {
    assert.ok(Date.now() < limite, "Cozinha não recebeu o lote.");
    await esperar(50);
  }
  for (const acao of ["iniciar", "finalizar"]) {
    const response = await fetch(`${httpUrl}/api/cozinha/lotes/${evento.loteId}/${acao}`, {
      method: "POST", headers: { Authorization: `Bearer ${tokenCozinha}` },
    });
    assert.equal(response.status, 200);
  }
  const fim = Date.now() + 7000;
  while (!alertas[0].length && Date.now() < fim) await esperar(30);
  assert.equal(alertas[0].length, 1);
  assert.equal(alertas[0][0].loteId, evento.loteId);
  assert.equal(alertas[1].length, 0);
  assert.equal((await consultar()).find(lote => lote.loteId === evento.loteId)?.status, "pronto");
});
