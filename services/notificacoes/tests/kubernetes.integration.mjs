import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomInt, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as esperar } from "node:timers/promises";
import { test } from "node:test";
import { io } from "socket.io-client";

const raiz = fileURLToPath(new URL("../../../", import.meta.url));
const saida = resolve(raiz, "test-results/p2-kubernetes");
const frontendRequire = createRequire(new URL("../../../frontend/package.json", import.meta.url));
const { chromium } = frontendRequire("@playwright/test");
const url = "http://localhost:8080";
const socketUrl = "http://localhost:3001";
const ns = ["--context=minikube", "-n", "restaurante"];

async function kube(args, input) {
  return await new Promise((resolve, reject) => {
    const child = spawn("kubectl", [...ns, ...args], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    child.stdout.on("data", data => { stdout += data; });
    child.stderr.resume(); // Diagnósticos potencialmente privados não entram no relatório.
    child.on("error", () => reject(new Error("Não foi possível executar kubectl.")));
    child.on("close", code => code === 0 ? resolve(stdout.trim()) : reject(new Error(`kubectl ${args[0]} falhou (codigo ${code}).`)));
    child.stdin.on("error", () => undefined);
    child.stdin.end(input);
  });
}

async function aguardar(nome, condicao, timeout = 60000) {
  const fim = Date.now() + timeout;
  while (Date.now() < fim) {
    if (await condicao()) return;
    await esperar(300);
  }
  throw new Error(`Tempo excedido: ${nome}.`);
}

test("P2 no Minikube: navegador/Gateway, AMQP, Socket.IO e persistência", { timeout: 480000 }, async () => {
  const credenciais = JSON.parse(await readFile(process.env.P2_K8S_CREDENTIALS ?? resolve(raiz, ".secrets/acessos-minikube.json"), "utf8"));
  const cozinha = credenciais.usuarios.find(user => user.role === "cozinha");
  const garcons = credenciais.usuarios.filter(user => user.role === "garcom");
  assert.ok(cozinha && garcons.length >= 2, "Necessárias contas privadas cozinha e dois garçons.");
  const verificacoes = [];
  const sockets = [];
  let browser, erro;
  try {
    const contexto = await new Promise((resolve, reject) => {
      const child = spawn("kubectl", ["config", "current-context"], { windowsHide: true });
      let value = "";
      child.stdout.on("data", data => { value += data; });
      child.on("error", reject);
      child.on("close", code => code === 0 ? resolve(value.trim()) : reject(new Error("Sem contexto Kubernetes.")));
    });
    assert.equal(contexto, "minikube");
    const recursos = JSON.parse(await kube(["get", "pods,svc,pvc", "-o", "json"]));
    const pvcs = recursos.items.filter(item => item.kind === "PersistentVolumeClaim").map(item => ({ nome: item.metadata.name, uid: item.metadata.uid, fase: item.status.phase }));
    assert.equal(pvcs.length, 2);
    assert.ok(pvcs.every(item => item.fase === "Bound"));
    for (const name of ["postgres", "rabbitmq", "cardapio", "gateway", "cozinha", "notificacoes"]) {
      assert.ok(recursos.items.some(item => item.kind === "Pod" && item.metadata.labels?.app === name &&
        item.status.conditions?.some(condition => condition.type === "Ready" && condition.status === "True")), `${name} precisa estar Ready.`);
    }
    verificacoes.push("seis servicos Ready e dois PVCs Bound");
    const login = async user => {
      const response = await fetch(url + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login: user.login, senha: user.senha }), signal: AbortSignal.timeout(10000) });
      assert.equal(response.status, 200);
      return await response.json();
    };
    const alertas = [[], []];
    for (const [i, user] of garcons.slice(0, 2).entries()) {
      const session = await login(user);
      const socket = io(socketUrl, { auth: { token: session.token }, transports: ["websocket"],
        extraHeaders: { Origin: url }, reconnection: false, autoConnect: false, timeout: 10000 });
      sockets.push(socket);
      socket.on("pedido.pronto", payload => alertas[i].push(payload));
      await new Promise((resolve, reject) => { socket.once("connect", resolve); socket.once("connect_error", () => reject(new Error("Socket recusou conexao autenticada."))); socket.connect(); });
    }
    const mesaNumero = randomInt(90000, 99999);
    const nomeMesa = `Mesa ${mesaNumero}`;
    const evento = {
      eventId: randomUUID(), tipo: "pedido.criado", ocorridoEm: new Date().toISOString(),
      loteId: randomUUID(), pedidoId: randomUUID(), mesaNumero, garcomId: garcons[0].id,
      status: "aguardando_preparacao", versao: 0, criadoEm: new Date().toISOString(),
      itens: [{ id: randomUUID(), nomeProduto: "Ensaio Kubernetes P2 — Baião de dois", quantidade: 2, removido: false }],
    };
    // Fixture identificada no relatório: somente o produtor Pedidos está ausente.
    const publicar = String.raw`import os,sys,json,pika
from app.infrastructure.mensageria import declarar_topologia
conn=pika.BlockingConnection(pika.URLParameters(os.environ['AMQP_URL']))
try:
 channel=conn.channel(); declarar_topologia(channel); channel.confirm_delivery()
 for evento in json.load(sys.stdin):
  channel.basic_publish(exchange='restaurante.eventos',routing_key='pedido.criado',body=json.dumps(evento,ensure_ascii=False).encode('utf-8'),mandatory=True,properties=pika.BasicProperties(delivery_mode=2,content_type='application/json',message_id=evento['eventId']))
finally: conn.close()
print('publicado')`;
    await kube(["exec", "-i", "deployment/cozinha", "--", "python", "-c", publicar], JSON.stringify([evento]));
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errosPagina = [];
    page.on("pageerror", failure => errosPagina.push(failure.name));
    await page.goto(url + "/cozinha");
    await page.waitForURL("**/login");
    await page.getByLabel("Usuário", { exact: true }).fill(cozinha.login);
    await page.getByLabel("Senha", { exact: true }).fill(cozinha.senha);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await page.waitForURL("**/cozinha");
    await page.getByRole("heading", { name: nomeMesa, exact: true }).waitFor();
    await mkdir(saida, { recursive: true });
    await page.screenshot({ path: resolve(saida, "desktop.png"), fullPage: true });
    await page.reload();
    await page.getByRole("heading", { name: nomeMesa, exact: true }).waitFor();
    verificacoes.push("SPA do pod Gateway: login, /me, reload direto e fila via AMQP entre pods");
    await page.getByRole("button", { name: new RegExp(`Iniciar preparo da mesa ${mesaNumero}`) }).click();
    await page.getByRole("button", { name: new RegExp(`Marcar como pronto da mesa ${mesaNumero}`) }).click();
    await page.getByRole("region", { name: /Prontos/ }).getByRole("heading", { name: nomeMesa, exact: true }).waitFor();
    await aguardar("alerta ao responsavel", async () => alertas[0].length > 0);
    assert.equal(alertas[0][0].loteId, evento.loteId);
    assert.equal(alertas[1].length, 0);
    verificacoes.push("preparo via Gateway e alerta Socket.IO apenas ao responsavel com JWT real");
    const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem("sabor-arte.session")));
    const consultar = async () => {
      try {
        const response = await fetch(url + "/api/cozinha/lotes", { headers: { Authorization: `Bearer ${session.token}` }, signal: AbortSignal.timeout(5000) });
        if (response.status !== 200) return null;
        return (await response.json()).find(item => item.loteId === evento.loteId);
      } catch { return null; }
    };
    const snapshot = await consultar();
    assert.equal(snapshot.status, "pronto");
    assert.equal(snapshot.versao, 2);
    for (const name of ["cozinha", "postgres"]) {
      await kube(["rollout", "restart", `deployment/${name}`]);
      await kube(["rollout", "status", `deployment/${name}`, "--timeout=150s"]);
      await aguardar(`fila apos restart ${name}`, async () => (await consultar())?.versao === 2);
      assert.deepEqual(await consultar(), snapshot);
      verificacoes.push(`snapshot completo preservado apos restart ${name}`);
    }
    const depois = JSON.parse(await kube(["get", "pvc", "-o", "json"]));
    assert.deepEqual(depois.items.map(item => ({ nome: item.metadata.name, uid: item.metadata.uid, fase: item.status.phase })), pvcs);
    verificacoes.push("mesmos PVCs Bound preservados sem exclusao de dados");
    await page.reload();
    await page.getByRole("region", { name: /Prontos/ }).getByRole("heading", { name: nomeMesa, exact: true }).waitFor();
    await page.setViewportSize({ width: 360, height: 800 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: resolve(saida, "mobile.png"), fullPage: true });
    assert.deepEqual(errosPagina, []);
    await page.getByRole("button", { name: "Sair", exact: true }).click();
    await page.waitForURL("**/login");
    assert.equal(await page.evaluate(() => sessionStorage.getItem("sabor-arte.session")), null);
    verificacoes.push("360px sem overflow, sem erros JavaScript e logout limpa sessao");
    const estadoFinal = JSON.parse(await kube(["get", "pods,svc,pvc", "-o", "json"]));
    await writeFile(resolve(saida, "recursos.json"), JSON.stringify(estadoFinal.items.map(item => ({
      kind: item.kind, nome: item.metadata.name,
      ...(item.kind === "Pod" ? { fase: item.status.phase, ready: item.status.conditions?.find(condition => condition.type === "Ready")?.status,
        imagens: item.status.containerStatuses?.map(container => ({ imagem: container.image, id: container.imageID })) } : {}),
      ...(item.kind === "PersistentVolumeClaim" ? { fase: item.status.phase, uid: item.metadata.uid } : {}),
    })), null, 2) + "\n");
  } catch (failure) { erro = failure; }
  finally {
    for (const socket of sockets) socket.disconnect();
    await browser?.close();
    await mkdir(saida, { recursive: true });
    // Nunca incluir credenciais, JWTs ou causas de drivers neste relatório.
    await writeFile(resolve(saida, "resultado.json"), JSON.stringify({ resultado: erro ? "reprovado" : "aprovado",
      ambiente: "Minikube local; todos os servicos exercitados em pods", verificacoes,
      limites: "Produtor pedido.criado e clientes garcom sao fixtures; sem Pedidos/P1, entrega ou fechamento. Recursos e lote de teste mantidos para inspecao local.",
      ...(erro ? { erro: "Falha de validacao; consultar etapa e saida local sanitizada." } : {}),
    }, null, 2) + "\n");
  }
  if (erro) throw new Error(erro instanceof assert.AssertionError ? "Uma verificacao do ensaio falhou." : "Ensaio Kubernetes nao concluiu: " + (erro.code ?? erro.name ?? "erro"));
});
