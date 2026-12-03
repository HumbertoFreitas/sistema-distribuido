import assert from "node:assert/strict";
import { test } from "node:test";
import { criarServidor } from "../src/servidor.js";

test("erros HTTP seguem o contrato sem abrir porta ou exigir broker", { timeout: 15000 }, async t => {
  const { app } = await criarServidor({ amqpUrl: "amqp://teste:teste@127.0.0.1:1/%2F",
    jwtSecret: "segredo-ficticio-exclusivo-testes-p2-32-bytes", allowedOrigin: "http://localhost:8080" });
  t.after(() => app.close());
  assert.equal((await app.inject("/health")).statusCode, 200);
  assert.equal((await app.inject("/ready")).statusCode, 503);
  for (const url of ["/health", "/ready?verificar=1"]) {
    const resposta = await app.inject({ method: "POST", url });
    assert.equal(resposta.statusCode, 405);
    assert.equal(resposta.json().error.code, "METHOD_NOT_ALLOWED");
    assert.equal(resposta.headers.allow, "GET, HEAD");
  }
  for (const [contentType, payload] of [["application/json", "{"], ["application/json", ""]]) {
    const resposta = await app.inject({ method: "POST", url: "/health",
      headers: { "content-type": contentType }, payload });
    assert.equal(resposta.statusCode, 400);
    assert.equal(resposta.json().error.code, "VALIDATION_ERROR");
    assert.ok(!resposta.body.includes("corpo-ficticio"));
  }
  // Não há POST nessa rota: tipo não suportado não cria uma operação pública.
  const metodoInvalido = await app.inject({ method: "POST", url: "/health",
    headers: { "content-type": "application/tipo-invalido" }, payload: "corpo-ficticio" });
  assert.equal(metodoInvalido.statusCode, 405);
  assert.equal(metodoInvalido.json().error.code, "METHOD_NOT_ALLOWED");
  const ausente = await app.inject("/rota-inexistente");
  assert.equal(ausente.statusCode, 404);
  assert.equal(ausente.json().error.code, "NOT_FOUND");
});
