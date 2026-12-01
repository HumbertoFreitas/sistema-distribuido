import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { setTimeout as esperar } from "node:timers/promises";
import { test } from "node:test";
import { Server } from "socket.io";
import { iniciarAlertas } from "../../../frontend/src/shared/services/socket.js";

// Fixture de transporte para o cliente; auth/origem reais são testados em servidor.test.ts.
test("cliente deduplica, reconcilia na conexão e limpa efeitos", async t => {
  const http = createServer();
  const io = new Server(http, { transports: ["websocket"] });
  await new Promise<void>(resolve => http.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>(resolve => io.close(() => resolve())));
  const address = http.address();
  assert.ok(address && typeof address === "object");
  const token = `teste.${Buffer.from(JSON.stringify({ exp: Date.now() / 1000 + 60 })).toString("base64url")}.teste`;
  let conexoes = 0;
  const recebidos: string[] = [];
  const conectado = new Promise<void>(resolve => {
    const limpar = iniciarAlertas(`http://127.0.0.1:${address.port}`, token,
      payload => recebidos.push(payload.eventId), () => { conexoes++; resolve(); });
    t.after(limpar);
  });
  await conectado;
  const alerta = { eventId: randomUUID(), pedidoId: randomUUID(), loteId: randomUUID(), mesaNumero: 1, status: "pronto" };
  io.emit("pedido.pronto", alerta);
  io.emit("pedido.pronto", alerta);
  io.emit("pedido.pronto", { ...alerta, eventId: randomUUID(), mesaNumero: true });
  await esperar(80);
  assert.equal(conexoes, 1);
  assert.deepEqual(recebidos, [alerta.eventId]);
});

test("limpeza repetida e expiração encerram a conexão", async t => {
  const http = createServer();
  const io = new Server(http, { transports: ["websocket"] });
  await new Promise<void>(resolve => http.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>(resolve => io.close(() => resolve())));
  const address = http.address();
  assert.ok(address && typeof address === "object");
  const url = `http://127.0.0.1:${address.port}`;
  const token = (exp: number) => `t.${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.t`;
  let limpar = () => {};
  await new Promise<void>(resolve => {
    limpar = iniciarAlertas(url, token(Date.now() / 1000 + 60), () => {}, resolve);
  });
  limpar(); limpar();
  await esperar(50);
  assert.equal(io.sockets.sockets.size, 0);
  const expira = iniciarAlertas(url, token(Date.now() / 1000 + 0.3), () => {}, () => {});
  t.after(expira);
  await esperar(450);
  assert.equal(io.sockets.sockets.size, 0);
});
