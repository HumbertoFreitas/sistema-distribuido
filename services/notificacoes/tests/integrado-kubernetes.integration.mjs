import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomInt, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { setTimeout as esperar } from "node:timers/promises";
import { io } from "socket.io-client";

const raiz = fileURLToPath(new URL("../../../", import.meta.url));
const saida = resolve(raiz, "test-results/p2-integrado");
const origem = "http://localhost:8080";
const falhas = process.env.P2_K8S_FALHAS === "1";

// Contexto e namespace fixos; stderr de drivers/kubectl nunca entra na evidência.
async function comando(args, ns = true) {
  return await new Promise((resolve, reject) => {
    const child = spawn("kubectl", [...(ns ? ["--context=minikube", "-n", "restaurante"] : []), ...args],
      { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let texto = "";
    child.stdout.on("data", data => { texto += data; });
    child.stderr.resume();
    const timer = setTimeout(() => { child.kill(); reject(new Error("kubectl excedeu o limite.")); }, 170000);
    child.once("error", () => { clearTimeout(timer); reject(new Error("kubectl indisponível.")); });
    child.once("close", code => {
      clearTimeout(timer);
      if (code === 0) resolve(texto.trim());
      else reject(new Error(`kubectl ${args[0]} não concluiu.`));
    });
  });
}

async function aguardar(nome, consultar, limite = 90000) {
  const fim = Date.now() + limite;
  while (Date.now() < fim) {
    const resultado = await consultar();
    if (resultado) return resultado;
    await esperar(500);
  }
  throw new Error(`Tempo excedido: ${nome}.`);
}

async function api(token, path, metodo = "GET", corpo, esperado = 200) {
  const resposta = await fetch(origem + path, {
    method: metodo, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(corpo === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }), signal: AbortSignal.timeout(20000),
  });
  // Não exibir corpo de erro, credenciais, URLs privadas ou requisição no assert.
  assert.equal(resposta.status, esperado, `${metodo} ${path}: status inesperado`);
  return resposta.status === 204 ? undefined : await resposta.json();
}

test("integração P1/P2/P3 real no Minikube, sem produtor fixture", {
  skip: process.env.P2_K8S_INTEGRADO !== "1", timeout: 900000,
}, async () => {
  const verificacoes = [], lotes = [], sockets = [], correlacao = [];
  let gerente, garcom, cozinha, mesa, pedidoId, brokerInterrompido = false, encerrado = false;
  let erro, etapa = "preflight", recursosIniciais;
  const desde = new Date().toISOString();
  const restaurarBroker = async () => {
    if (!brokerInterrompido) return;
    await comando(["scale", "deployment/rabbitmq", "--replicas=1"]);
    await comando(["rollout", "status", "deployment/rabbitmq", "--timeout=150s"]);
    brokerInterrompido = false;
  };
  const pararBroker = async () => {
    assert.ok(falhas);
    // Marcar antes da chamada: uma resposta perdida também exige restauração.
    brokerInterrompido = true;
    await comando(["scale", "deployment/rabbitmq", "--replicas=0"]);
    await aguardar("broker parado", async () =>
      JSON.parse(await comando(["get", "pods", "-l", "app=rabbitmq", "-o", "json"])).items.length === 0);
  };
  try {
    assert.equal(await comando(["config", "current-context"], false), "minikube");
    recursosIniciais = JSON.parse(await comando(["get", "pods,pvc,deployments", "-o", "json"])).items;
    for (const nome of ["postgres", "rabbitmq", "pedidos", "cardapio", "gateway", "cozinha", "notificacoes"]) {
      assert.ok(recursosIniciais.some(item => item.kind === "Pod" && item.metadata.labels?.app === nome &&
        item.status.conditions?.some(c => c.type === "Ready" && c.status === "True")), `${nome} precisa estar Ready`);
    }
    assert.equal(recursosIniciais.find(item => item.kind === "Deployment" && item.metadata.name === "rabbitmq")?.spec.replicas, 1);
    const pvcs = items => items.filter(item => item.kind === "PersistentVolumeClaim")
      .map(item => ({ nome: item.metadata.name, uid: item.metadata.uid, fase: item.status.phase }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
    assert.equal(pvcs(recursosIniciais).length, 2);
    assert.ok(pvcs(recursosIniciais).every(pvc => pvc.fase === "Bound"));
    const arquivo = process.env.P2_K8S_CREDENTIALS ?? resolve(raiz, ".secrets/acessos-minikube.json");
    const contas = JSON.parse(await readFile(arquivo, "utf8")).usuarios;
    const login = async role => {
      const conta = contas.find(user => user.role === role);
      assert.ok(conta, `Conta ${role} necessária`);
      return await api(null, "/api/auth/login", "POST", { login: conta.login, senha: conta.senha });
    };
    gerente = await login("gerente"); cozinha = await login("cozinha"); garcom = await login("garcom");
    const outraConta = contas.find(user => user.role === "garcom" && user.id !== garcom.usuario.id);
    assert.ok(outraConta, "Segundo garçom necessário");
    const outro = await api(null, "/api/auth/login", "POST", { login: outraConta.login, senha: outraConta.senha });
    assert.notEqual(outro.usuario.id, garcom.usuario.id);
    const alertas = [[], []];
    for (const [i, sessao] of [garcom, outro].entries()) {
      const socket = io("http://localhost:3001", { auth: { token: sessao.token },
        transports: ["websocket"], extraHeaders: { Origin: origem }, reconnection: true, autoConnect: false, timeout: 10000 });
      sockets.push(socket);
      socket.on("pedido.pronto", payload => alertas[i].push(payload));
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Socket sem conexão.")), 15000);
        socket.once("connect", () => { clearTimeout(timer); resolve(); });
        socket.once("connect_error", () => { clearTimeout(timer); reject(new Error("Socket recusou autenticação.")); });
        socket.connect();
      });
    }
    const produtos = await api(garcom.token, "/api/produtos");
    const produto = produtos.find(item => item.disponivel && item.ativo);
    assert.ok(produto, "Produto real disponível necessário");
    const mesas = await api(gerente.token, "/api/mesas");
    let numero;
    do { numero = randomInt(1000000, 2000000); } while (mesas.some(item => item.numero === numero));
    etapa = "abrir comanda exclusiva";
    mesa = await api(gerente.token, "/api/mesas", "POST", { numero }, 201);
    pedidoId = (await api(garcom.token, "/api/pedidos", "POST", { mesaId: mesa.id }, 201)).id;
    const path = `/api/pedidos/${pedidoId}`;
    await api(outro.token, path, "GET", undefined, 403);
    assert.ok(!(await api(outro.token, "/api/pedidos")).some(item => item.id === pedidoId));
    const consultar = () => api(garcom.token, path);
    const fila = () => api(cozinha.token, "/api/cozinha/lotes");
    const outbox = async loteId => JSON.parse(await comando(["exec", "deployment/cozinha", "--", "python", "-c",
      "import os,json; from uuid import UUID; from app.infrastructure.repositorio import RepositorioPreparo; " +
      "r=RepositorioPreparo(os.environ['DATABASE_URL']); " +
      `print(json.dumps([{'eventId':str(e.eventId),'versao':e.versao,'tipo':e.tipo} for e in r.pendentes(UUID('${loteId}'))]))`]));
    for (let rodada = 0; rodada < 2; rodada++) {
      etapa = `rodada ${rodada + 1}`;
      const item = await api(garcom.token, path + "/itens", "POST", { produtoId: produto.id, quantidade: 1 }, 201);
      const loteId = randomUUID(); lotes.push(loteId);
      if (falhas && rodada === 0) await pararBroker();
      const confirmacao = await api(garcom.token, path + "/lotes", "POST", { loteId }, falhas && rodada === 0 ? 503 : 201);
      if (falhas && rodada === 0) {
        assert.equal(confirmacao.error.code, "DEPENDENCY_UNAVAILABLE");
        assert.equal((await consultar()).lotes.find(lote => lote.id === loteId)?.envioPendente, true);
        await restaurarBroker();
        await aguardar("retry autônomo Pedidos", async () =>
          (await consultar()).lotes.find(lote => lote.id === loteId)?.envioPendente === false);
        verificacoes.push("Pedidos: confirmação 503 recuperada sem repetir POST");
      }
      const inicial = await aguardar("lote real na Cozinha", async () => (await fila()).find(lote => lote.loteId === loteId));
      assert.equal(inicial.versao, 0);
      assert.deepEqual(inicial.itens.map(i => i.id), [item.id]);
      const cozinhaPath = `/api/cozinha/lotes/${loteId}`;
      const iniciado = await api(cozinha.token, cozinhaPath + "/iniciar", "POST");
      assert.equal(iniciado.versao, 1);
      if (falhas && rodada === 0) await pararBroker();
      await api(cozinha.token, cozinhaPath + "/finalizar", "POST", undefined, falhas && rodada === 0 ? 503 : 200);
      let eventoPendente;
      if (falhas && rodada === 0) {
        const pendentes = await outbox(loteId);
        eventoPendente = pendentes.find(evento => evento.tipo === "pedido.pronto");
        assert.ok(eventoPendente);
        assert.equal(eventoPendente.versao, 2);
        await api(cozinha.token, cozinhaPath + "/finalizar", "POST", undefined, 503);
        assert.deepEqual(await outbox(loteId), pendentes);
        await restaurarBroker();
        await aguardar("outbox Cozinha drenada", async () => (await outbox(loteId)).length === 0);
        verificacoes.push("Cozinha: 503 com commit, retry estável e retomada automática sem nova versão");
      }
      await aguardar("projeção pronta em Pedidos", async () => (await consultar()).lotes.find(lote => lote.id === loteId)?.status === "pronto");
      const alerta = await aguardar("alerta ao responsável", async () => alertas[0].find(alerta => alerta.loteId === loteId));
      assert.equal(alerta.pedidoId, pedidoId);
      if (eventoPendente) assert.equal(alerta.eventId, eventoPendente.eventId);
      await esperar(1000);
      assert.equal(alertas[1].filter(alerta => lotes.includes(alerta.loteId)).length, 0);
      const pronto = (await fila()).find(lote => lote.loteId === loteId);
      assert.equal(pronto.status, "pronto"); assert.equal(pronto.versao, 2);
      assert.equal((await api(cozinha.token, cozinhaPath + "/finalizar", "POST")).versao, 2);
      await api(garcom.token, `${path}/lotes/${loteId}/entregar`, "POST");
      await api(garcom.token, `${path}/lotes/${loteId}/entregar`, "POST");
      const comanda = await consultar();
      assert.equal(comanda.lotes.filter(lote => lote.id === loteId).length, 1);
      assert.equal(comanda.lotes.length, rodada + 1);
      assert.ok(comanda.lotes.every(lote => lote.status === "entregue"));
      verificacoes.push(`rodada ${rodada + 1}: item novo, lote único, preparo v2, alerta direcionado, entrega idempotente`);
    }
    etapa = "reconexão e fechamento";
    sockets[0].disconnect(); sockets[0].connect();
    await aguardar("reconexão Socket.IO", async () => sockets[0].connected);
    assert.ok((await consultar()).lotes.every(lote => lote.status === "entregue"));
    const final = await api(garcom.token, path + "/encerrar", "POST");
    assert.ok(final.finalizadoEm);
    assert.equal((await api(garcom.token, path + "/encerrar", "POST")).finalizadoEm, final.finalizadoEm);
    encerrado = true;
    verificacoes.push("reconsulta REST após reconexão; fechamento idempotente");
    const recursosFinais = JSON.parse(await comando(["get", "pods,pvc", "-o", "json"])).items;
    assert.deepEqual(pvcs(recursosFinais), pvcs(recursosIniciais));
    verificacoes.push("mesmos PVCs Bound preservados");
    etapa = "correlação de logs";
    for (const servico of ["pedidos", "cardapio", "cozinha", "notificacoes"]) {
      const logs = await comando(["logs", `deployment/${servico}`, `--since-time=${desde}`]);
      // Somente IDs/versões conhecidos, nunca a linha bruta ou payload de terceiros.
      const entradas = logs.split("\n").filter(linha => linha.includes(pedidoId));
      for (const loteId of lotes) {
        for (const linha of entradas.filter(linha => linha.includes(loteId))) {
          const eventId = linha.match(/eventId["=:\s]+([0-9a-f-]{36})/)?.[1];
          const versao = linha.match(/versao["=:\s]+(\d+)/)?.[1];
          correlacao.push({ servico, pedidoId, loteId, ...(eventId ? { eventId } : {}),
            ...(versao ? { versao: Number(versao) } : {}) });
        }
      }
    }
  } catch (failure) {
    // O texto de exceções HTTP/Socket/driver pode conter informações privadas.
    erro = failure instanceof assert.AssertionError ? "assertiva não atendida" : "etapa não concluída";
  } finally {
    for (const socket of sockets) socket.disconnect();
    try { await restaurarBroker(); }
    catch { erro = "restauração do broker pendente; executar scale replicas=1 e conferir rollout"; }
    if (mesa && gerente && (!pedidoId || encerrado)) {
      try { await api(gerente.token, `/api/mesas/${mesa.id}`, "DELETE", undefined, 204); }
      catch { verificacoes.push("mesa exclusiva mantida; desativação automática não concluiu"); }
    }
    await mkdir(saida, { recursive: true });
    await writeFile(resolve(saida, "resultado.json"), JSON.stringify({
      resultado: erro ? "não concluído" : "aprovado", etapa, falhasAtivadas: falhas,
      pedidoId, lotes, verificacoes, correlacao,
      imagens: recursosIniciais?.filter(item => item.kind === "Pod").map(item => ({
        servico: item.metadata.labels?.app, imagens: item.status.containerStatuses?.map(c => ({ imagem: c.image, id: c.imageID })),
      })),
      limites: ["Ensaio por REST/Socket.IO, não comprova cliques nas telas.",
        "Não injeta duplicatas AMQP, versões antigas, corrida de retirada ou timeout HTTP.",
        "CT-15 completo exige correlação gRPC/P1/P3; ausência de logs não aprova o critério.",
        "Histórico da comanda e lotes preservado; falha pode deixar comanda aberta para inspeção."],
      ...(erro ? { erro } : {}),
    }, null, 2) + "\n");
  }
  if (erro) throw new Error(`Ensaio não concluiu em ${etapa}: ${erro}.`);
});
