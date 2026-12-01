import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { connect } from "amqplib";
import { io } from "socket.io-client";
import { AmbienteRecuperacao } from "./recuperacao/ambiente.ts";

const gatewayRequire = createRequire(new URL("../../gateway/package.json", import.meta.url));
const frontendRequire = createRequire(new URL("../../../frontend/package.json", import.meta.url));
const { buildApp } = await import(new URL("../../gateway/src/app.ts", import.meta.url).href);
const { chromium } = frontendRequire("@playwright/test");
const { hashSync } = gatewayRequire("bcrypt");
const saida = new URL("../../../test-results/cozinha-gateway/", import.meta.url);

test("SPA e Gateway reais: login → fila AMQP → iniciar → finalizar → logout", { timeout: 360000 }, async t => {
  const ambiente = new AmbienteRecuperacao(t.signal);
  let gateway, browser, erro;
  const sockets = [];
  const verificacoes = [];
  try {
    await ambiente.iniciar();
    const senha = randomBytes(24).toString("hex");
    const usuarios = ["cozinha", "garcom", "outro-garcom"].map(login => ({ id: randomUUID(), login,
      role: login === "cozinha" ? "cozinha" : "garcom", senhaHash: hashSync(senha, 4) }));
    gateway = await buildApp({ logger: false, env: {
      JWT_SECRET: ambiente.segredo, AUTH_USERS_JSON: JSON.stringify(usuarios), COZINHA_URL: ambiente.http,
      FRONTEND_DIST_DIR: fileURLToPath(new URL("../../../frontend/dist", import.meta.url)), SOCKET_PUBLIC_URL: ambiente.socket,
    } });
    const url = await gateway.listen({ host: "127.0.0.1", port: 0 });
    const alertas = [[], []];
    let tokenGarcom;
    for (const [i, usuario] of usuarios.slice(1).entries()) {
      const login = await fetch(url + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login: usuario.login, senha }) });
      assert.equal(login.status, 200);
      const sessao = await login.json();
      if (i === 0) tokenGarcom = sessao.token;
      const socket = io(ambiente.socket, { auth: { token: sessao.token }, transports: ["websocket"],
        extraHeaders: { Origin: "http://localhost:8080" }, reconnection: false, autoConnect: false, timeout: 5000 });
      sockets.push(socket);
      socket.on("pedido.pronto", payload => alertas[i].push(payload));
      await new Promise((resolve, reject) => { socket.once("connect", resolve); socket.once("connect_error", reject); socket.connect(); });
    }
    const evento = {
      eventId: randomUUID(), tipo: "pedido.criado", ocorridoEm: new Date().toISOString(),
      loteId: randomUUID(), pedidoId: randomUUID(), mesaNumero: 7, garcomId: usuarios[1].id,
      status: "aguardando_preparacao", versao: 0, criadoEm: new Date().toISOString(),
      itens: [{ id: randomUUID(), nomeProduto: "Baião de dois", quantidade: 2, removido: false }],
    };
    const conexao = await connect(ambiente.amqp);
    try {
      const canal = await conexao.createConfirmChannel();
      canal.publish("restaurante.eventos", "pedido.criado", Buffer.from(JSON.stringify(evento)), { persistent: true, mandatory: true });
      await canal.waitForConfirms();
    } finally { await conexao.close(); }
    // Somente o produtor Pedidos é fixture: navegador, JWT, proxy, banco, broker e Cozinha são reais.
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errosPagina = [];
    page.on("pageerror", failure => errosPagina.push(failure.message));
    await page.goto(url + "/cozinha");
    await page.waitForURL("**/login");
    await page.getByLabel("Usuário", { exact: true }).fill("cozinha");
    await page.getByLabel("Senha", { exact: true }).fill(senha);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await page.waitForURL("**/cozinha");
    await page.getByRole("heading", { name: "Mesa 07" }).waitFor();
    assert.equal(await page.title(), "Cozinha · Sabor & Arte");
    assert.equal(await page.locator("main").count(), 1);
    await mkdir(saida, { recursive: true });
    await page.screenshot({ path: fileURLToPath(new URL("desktop.png", saida)), fullPage: true });
    verificacoes.push("login real e fila recebida por AMQP via Gateway");
    await page.reload();
    await page.getByRole("heading", { name: "Mesa 07" }).waitFor();
    verificacoes.push("reload direto /cozinha com /me real e fallback SPA");
    await page.getByRole("button", { name: /Iniciar preparo da mesa 07/ }).click();
    await page.getByRole("region", { name: /Em preparo/ }).getByRole("heading", { name: "Mesa 07" }).waitFor();
    await page.getByRole("button", { name: /Marcar como pronto da mesa 07/ }).click();
    await page.getByRole("region", { name: /Prontos/ }).getByRole("heading", { name: "Mesa 07" }).waitFor();
    const sessao = await page.evaluate(() => JSON.parse(sessionStorage.getItem("sabor-arte.session")));
    const resposta = await fetch(url + "/api/cozinha/lotes", { headers: { Authorization: `Bearer ${sessao.token}` } });
    assert.equal(resposta.status, 200);
    const lote = (await resposta.json()).find(item => item.loteId === evento.loteId);
    assert.equal(lote.status, "pronto");
    assert.equal(lote.versao, 2);
    verificacoes.push("iniciar/finalizar pelo navegador persistem pronto v2");
    await ambiente.aguardar("alerta ao garcom autenticado pelo Gateway", async () => alertas[0].length > 0);
    assert.equal(alertas[0][0].loteId, evento.loteId);
    assert.equal(alertas[1].length, 0);
    verificacoes.push("Notificacoes aceita JWT do Gateway e alerta somente o garcom responsavel");
    await page.setViewportSize({ width: 360, height: 800 });
    await page.screenshot({ path: fileURLToPath(new URL("mobile.png", saida)), fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    verificacoes.push("360px sem overflow horizontal");
    const bloqueada = await fetch(url + `/interno/lotes/${evento.loteId}/itens/${evento.itens[0].id}`, {
      method: "DELETE", headers: { Authorization: `Bearer ${sessao.token}` },
    });
    assert.equal(bloqueada.status, 404);
    assert.equal((await fetch(url + "/api/cozinha/lotes", { headers: { Authorization: `Bearer ${tokenGarcom}` } })).status, 403);
    verificacoes.push("rota interna bloqueada e backend nega perfil garcom");
    await page.getByRole("button", { name: "Sair", exact: true }).click();
    await page.waitForURL("**/login");
    assert.equal(await page.evaluate(() => sessionStorage.getItem("sabor-arte.session")), null);
    assert.deepEqual(errosPagina, []);
    verificacoes.push("logout limpa sessao; sem erros JavaScript");
  } catch (failure) { erro = failure; }
  finally {
    for (const socket of sockets) socket.disconnect();
    await browser?.close();
    await gateway?.close();
    try { await ambiente.limpar(); } catch (failure) { erro ??= failure; }
    await mkdir(saida, { recursive: true });
    await writeFile(new URL("resultado.json", saida), JSON.stringify({
      resultado: erro ? "reprovado" : "aprovado", ambiente: "Docker descartável e Gateway local; Chromium com build SPA real",
      verificacoes, limpeza: ambiente.evidencias.limpeza,
      limite: "Produtor pedido.criado de teste; sem Pedidos/P1 e sem Kubernetes",
      ...(erro ? { erro: ambiente.mensagemSegura(erro) } : {}),
    }, null, 2) + "\n");
  }
  if (erro) throw new Error(ambiente.mensagemSegura(erro));
});
