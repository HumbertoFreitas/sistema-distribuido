import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import Fastify from "fastify";
import fastifyJwt from "@fastify/jwt";
import { connect } from "amqplib";
import type { ConfirmChannel } from "amqplib";
import { io, type Socket } from "socket.io-client";
import { AmbienteRecuperacao } from "./recuperacao/ambiente.js";

type Lote = {
  loteId: string; pedidoId: string; mesaNumero: number; garcomId: string;
  status: string; versao: number; criadoEm: string;
  itens: { id: string; nomeProduto: string; quantidade: number; removido: boolean }[];
};
type Evento = Lote & { eventId: string; tipo: string; ocorridoEm: string };
type Registro = { eventId: string; loteId: string; versao: number; publicado: boolean; payload: Evento };
type Alerta = { eventId: string; pedidoId: string; loteId: string; mesaNumero: number; status: string };

test("P2: recuperação real do broker e preservação após SIGKILL da Cozinha", { timeout: 600000 }, async t => {
  const ambiente = new AmbienteRecuperacao(t.signal);
  const assinador = Fastify();
  const sockets: Socket[] = [];
  const fases: Record<string, unknown>[] = [];
  ambiente.evidencias.cenarios = fases;
  let falha: unknown;
  let aprovado = false;
  try {
    await ambiente.iniciar();
    await assinador.register(fastifyJwt, { secret: ambiente.segredo });
    const garcomA = randomUUID(), garcomB = randomUUID();
    const token = (sub: string, role: string) => assinador.jwt.sign({ sub, role, exp: Math.floor(Date.now() / 1000) + 1800 });
    const tokenCozinha = token(randomUUID(), "cozinha");
    const alertas: Alerta[][] = [[], []];
    for (const [i, id] of [garcomA, garcomB].entries()) {
      const socket = io(ambiente.socket, { transports: ["websocket"], auth: { token: token(id, "garcom") },
        extraHeaders: { Origin: "http://localhost:8080" }, reconnection: false, autoConnect: false, timeout: 5000 });
      sockets.push(socket);
      socket.on("pedido.pronto", (payload: Alerta) => alertas[i].push(payload));
      await new Promise<void>((resolve, reject) => { socket.once("connect", resolve); socket.once("connect_error", reject); socket.connect(); });
    }
    const idsSocket = sockets.map(s => s.id);
    const acoes = new Map<string, number>();
    async function http(path: string, method = "GET", esperado = 200) {
      if (method !== "GET") acoes.set(path, (acoes.get(path) ?? 0) + 1);
      const resposta = await fetch(ambiente.http + path, { method, signal: AbortSignal.timeout(15000),
        headers: { Authorization: `Bearer ${tokenCozinha}`, "X-Internal-Service-Token": ambiente.interno } });
      const body = await resposta.json();
      assert.equal(resposta.status, esperado, `${method} retornou ${resposta.status}: ${JSON.stringify(body)}`);
      if (esperado === 503) {
        assert.equal(body.error.code, "DEPENDENCY_UNAVAILABLE");
        assert.match(body.error.message, /gravada.*pendente/i);
      }
      return body;
    }
    const fila = () => http("/api/cozinha/lotes") as Promise<Lote[]>;
    const alterar = (evento: Evento, acao: string, esperado = 200) => http(`/api/cozinha/lotes/${evento.loteId}/${acao}`, "POST", esperado) as Promise<Lote>;
    const retirar = (evento: Evento, item: number, esperado = 200) => http(`/interno/lotes/${evento.loteId}/itens/${evento.itens[item].id}`, "DELETE", esperado) as Promise<Lote>;
    const registros = () => ambiente.banco<Registro[]>(
      "SELECT coalesce(json_agg(json_build_object('eventId',event_id,'loteId',lote_id,'versao',versao,'publicado',publicado_em IS NOT NULL,'payload',payload) ORDER BY lote_id,versao),'[]'::json) FROM evento_pendente");
    const bancoCompleto = () => ambiente.banco<Record<string, unknown>>(
      "SELECT json_build_object('lotes',(SELECT json_agg(l ORDER BY id) FROM lote_preparo l),'itens',(SELECT json_agg(i ORDER BY id) FROM item_preparo i),'eventos',(SELECT json_agg(e ORDER BY lote_id,versao) FROM evento_pendente e))");
    const semPendencias = async () => (await registros()).every(r => r.publicado);
    const criarEvento = (mesaNumero: number): Evento => ({
      eventId: randomUUID(), tipo: "pedido.criado", ocorridoEm: new Date().toISOString(),
      loteId: randomUUID(), pedidoId: randomUUID(), mesaNumero, garcomId: garcomA,
      status: "aguardando_preparacao", versao: 0, criadoEm: new Date().toISOString(),
      itens: [{ id: randomUUID(), nomeProduto: "Arroz de teste", quantidade: 2, removido: false },
        { id: randomUUID(), nomeProduto: "Suco de teste", quantidade: 1, removido: false }],
    });
    async function canal<T>(operacao: (channel: ConfirmChannel) => Promise<T>): Promise<T> {
      const conexao = await connect(ambiente.amqp, { timeout: 5000 });
      conexao.on("error", () => undefined);
      try {
        const channel = await conexao.createConfirmChannel();
        channel.on("error", () => undefined);
        return await operacao(channel);
      } finally { await conexao.close().catch(() => undefined); }
    }
    const enviar = (eventos: Evento[]) => canal(async channel => {
      for (const evento of eventos) channel.publish("restaurante.eventos", "pedido.criado", Buffer.from(JSON.stringify(evento)),
        { persistent: true, mandatory: true, messageId: evento.eventId, contentType: "application/json" });
      await channel.waitForConfirms();
    });
    const consumirStatus = () => canal(async channel => {
      const recebidos: Evento[] = [];
      for (;;) {
        const mensagem = await channel.get("pedidos.status", { noAck: false });
        if (!mensagem) return recebidos;
        recebidos.push(JSON.parse(mensagem.content.toString("utf8")) as Evento);
        channel.ack(mensagem);
      }
    });
    const observarFila = async (...eventos: Evento[]) => ambiente.aguardar("lotes materializados", async () => {
      const lotes = await fila();
      return eventos.every(evento => lotes.some(l => l.loteId === evento.loteId));
    });
    const servicosInalterados = async (antes: unknown[]) => {
      assert.deepEqual(await Promise.all([ambiente.estado(ambiente.nomes.cozinha), ambiente.estado(ambiente.nomes.notificacoes)]), antes,
        "Recuperação do broker não pode reiniciar serviços para mascarar falha de reconexão.");
      assert.deepEqual(sockets.map(s => s.id), idsSocket);
      assert.ok(sockets.every(s => s.connected));
    };
    const verificarMensagens = (recebidos: Evento[], esperados: Registro[]) => {
      const porId = new Map(esperados.map(r => [r.eventId, r.payload]));
      assert.deepEqual(new Set(recebidos.map(e => e.eventId)), new Set(porId.keys()));
      const versoes = new Map<string, number>();
      for (const evento of recebidos) {
        assert.deepEqual(evento, porId.get(evento.eventId), "Reenvio deve preservar o envelope/snapshot inteiro.");
        assert.ok(evento.versao >= (versoes.get(evento.loteId) ?? 0), "Eventos do lote devem sair na ordem de versão.");
        versoes.set(evento.loteId, evento.versao);
      }
    };
    const verificarAlertas = async (esperados: Registro[]) => {
      const prontos = esperados.filter(r => r.payload.tipo === "pedido.pronto");
      await ambiente.aguardar("alertas direcionados após consumo", async () => prontos.every(r => alertas[0].some(a => a.eventId === r.eventId)));
      assert.equal(alertas[1].length, 0, "Garçom B não pode receber alertas de A.");
      for (const registro of prontos) {
        for (const alerta of alertas[0].filter(a => a.eventId === registro.eventId)) {
          const p = registro.payload;
          assert.deepEqual(alerta, { eventId: p.eventId, pedidoId: p.pedidoId, loteId: p.loteId, mesaNumero: p.mesaNumero, status: "pronto" });
        }
      }
    };
    async function fase(nome: string, executar: () => Promise<Record<string, unknown>>) {
      console.log(`P2: ${nome}`);
      const inicio = performance.now();
      try {
        const prova = await executar();
        fases.push({ nome, resultado: "aprovado", duracaoMs: Math.round(performance.now() - inicio), ...prova });
      } catch (erro) {
        fases.push({ nome, resultado: "reprovado", motivo: ambiente.mensagemSegura(erro) });
        throw erro;
      }
    }
    const base = criarEvento(1), primeiro = criarEvento(2), segundo = criarEvento(3);
    await enviar([base, primeiro, segundo]);
    await observarFila(base, primeiro, segundo);
    await alterar(base, "iniciar"); await alterar(base, "finalizar");
    await ambiente.aguardar("baseline publicada", semPendencias);
    const publicadosAntes = await registros();
    await verificarAlertas(publicadosAntes);
    const mensagensAntes = await canal(async c => (await c.checkQueue("pedidos.status")).messageCount);
    assert.equal(mensagensAntes, 2);

    await fase("RabbitMQ parado/restabelecido com serviços e sockets ligados", async () => {
      const servicosAntes = await Promise.all([ambiente.estado(ambiente.nomes.cozinha), ambiente.estado(ambiente.nomes.notificacoes)]);
      await ambiente.docker(["stop", "--time", "10", ambiente.nomes.broker]);
      await ambiente.aguardar("Notificações não pronta sem broker", async () => await ambiente.status(ambiente.socket, "/ready") === 503);
      assert.equal(await ambiente.status(ambiente.socket, "/health"), 200);
      assert.equal(await ambiente.status(ambiente.http, "/health"), 200);
      assert.equal(await ambiente.status(ambiente.http, "/ready"), 200);
      await alterar(primeiro, "iniciar", 503); await alterar(primeiro, "finalizar", 503);
      await retirar(segundo, 0, 503); await alterar(segundo, "iniciar", 503); await alterar(segundo, "finalizar", 503);
      const antes = await registros(), pendentes = antes.filter(r => !r.publicado);
      assert.equal(pendentes.length, 5);
      assert.deepEqual(pendentes.filter(r => r.loteId === primeiro.loteId).map(r => r.versao), [1, 2]);
      assert.deepEqual(pendentes.filter(r => r.loteId === segundo.loteId).map(r => r.versao), [1, 2, 3]);
      assert.equal(pendentes.filter(r => r.payload.tipo === "pedido.pronto").some(r => alertas[0].some(a => a.eventId === r.eventId)), false);
      const consultas = await fila();
      assert.equal(consultas.find(l => l.loteId === primeiro.loteId)?.status, "pronto");
      assert.equal(consultas.find(l => l.loteId === segundo.loteId)?.itens.find(i => i.id === segundo.itens[0].id)?.removido, true);
      const chamadasAntes = [...acoes];
      const inicioRetorno = performance.now();
      await ambiente.iniciarServico("broker");
      await ambiente.aguardar("reconexão Notificações", async () => await ambiente.status(ambiente.socket, "/ready") === 200);
      await ambiente.aguardar("retry periódico drenar outbox sem HTTP", semPendencias);
      const recuperacaoMs = Math.round(performance.now() - inicioRetorno);
      assert.deepEqual([...acoes], chamadasAntes);
      const depois = await registros();
      assert.deepEqual(depois.map(r => r.payload), antes.map(r => r.payload));
      verificarMensagens(await consumirStatus(), antes);
      await verificarAlertas(antes);
      await servicosInalterados(servicosAntes);
      const novo = criarEvento(4);
      await enviar([novo]); await observarFila(novo);
      await alterar(novo, "iniciar"); await alterar(novo, "finalizar");
      await ambiente.aguardar("novo lote publicado após reconexão", semPendencias);
      await verificarAlertas(await registros());
      await servicosInalterados(servicosAntes);
      await consumirStatus();
      return { eventosPendentesRecuperados: pendentes.map(r => ({ eventId: r.eventId, loteId: r.loteId, versao: r.versao })),
        mensagensDuraveisAnteriores: mensagensAntes, recuperacaoMs, semRepeticaoHttp: true, servicosNaoReiniciados: true, socketsMantidos: true, novoLoteRecebido: true };
    });

    const preparo = criarEvento(5), cancelamento = criarEvento(6), recebidoOffline = criarEvento(7);
    await enviar([preparo, cancelamento]); await observarFila(preparo, cancelamento);
    await retirar(preparo, 0); await alterar(preparo, "iniciar");
    await ambiente.aguardar("baseline antes de reinício", semPendencias);
    await consumirStatus();

    await fase("SIGKILL da Cozinha com broker disponível preserva fila e consumo", async () => {
      const filaAntes = await fila();
      const bancoAntes = await bancoCompleto();
      const processoAntes = await ambiente.estado(ambiente.nomes.cozinha);
      const bancoRodando = await ambiente.estado(ambiente.nomes.banco);
      const inicioQueda = performance.now();
      await ambiente.docker(["kill", "--signal", "KILL", ambiente.nomes.cozinha]);
      assert.equal((await ambiente.estado(ambiente.nomes.cozinha)).exitCode, 137);
      assert.deepEqual(await bancoCompleto(), bancoAntes);
      await enviar([preparo, recebidoOffline, recebidoOffline]);
      await ambiente.iniciarServico("cozinha");
      await ambiente.aguardar("Cozinha pronta após SIGKILL", async () => await ambiente.status(ambiente.http, "/ready") === 200);
      const indisponibilidadeObservadaMs = Math.round(performance.now() - inicioQueda);
      await observarFila(recebidoOffline);
      const filaDepois = await fila();
      assert.deepEqual(filaDepois.filter(l => l.loteId !== recebidoOffline.loteId), filaAntes);
      assert.equal(filaDepois.filter(l => l.loteId === recebidoOffline.loteId).length, 1);
      assert.equal(filaDepois.find(l => l.loteId === preparo.loteId)?.versao, 2);
      assert.equal(filaDepois.find(l => l.loteId === preparo.loteId)?.itens.find(i => i.id === preparo.itens[0].id)?.removido, true);
      assert.notEqual((await ambiente.estado(ambiente.nomes.cozinha)).iniciadoEm, processoAntes.iniciadoEm);
      assert.deepEqual(await ambiente.estado(ambiente.nomes.banco), bancoRodando);
      return { filaPreservada: true, retiradaPreservada: true, bancoNaoReiniciado: true, consumoDeFilaOffline: true, duplicatasSemReset: true, exitCodeDoCrash: 137, indisponibilidadeObservadaMs };
    });

    await fase("SIGKILL com outbox pendente preserva identidades e recupera automaticamente", async () => {
      const notificacoesAntes = await ambiente.estado(ambiente.nomes.notificacoes);
      const bancoAntes = await ambiente.estado(ambiente.nomes.banco);
      await ambiente.docker(["stop", "--time", "10", ambiente.nomes.broker]);
      await ambiente.aguardar("Notificações desconectada na segunda queda", async () => await ambiente.status(ambiente.socket, "/ready") === 503);
      await alterar(preparo, "finalizar", 503);
      await retirar(cancelamento, 0, 503); await retirar(cancelamento, 1, 503);
      await alterar(recebidoOffline, "iniciar", 503); await alterar(recebidoOffline, "finalizar", 503);
      const antes = await registros(), pendentes = antes.filter(r => !r.publicado);
      assert.equal(pendentes.length, 5);
      const filaAntes = await fila();
      assert.equal(filaAntes.some(l => l.loteId === cancelamento.loteId), false);
      const persistenciaAntes = await bancoCompleto();
      const processoAntes = await ambiente.estado(ambiente.nomes.cozinha);
      await ambiente.docker(["kill", "--signal", "KILL", ambiente.nomes.cozinha]);
      assert.deepEqual(await bancoCompleto(), persistenciaAntes);
      const inicioPartida = performance.now();
      await ambiente.iniciarServico("cozinha");
      await ambiente.aguardar("readiness sem broker após reinício", async () => await ambiente.status(ambiente.http, "/ready") === 200);
      const partidaSemBrokerMs = Math.round(performance.now() - inicioPartida);
      assert.deepEqual(await fila(), filaAntes);
      assert.deepEqual(await bancoCompleto(), persistenciaAntes);
      assert.deepEqual(await registros(), antes);
      assert.notEqual((await ambiente.estado(ambiente.nomes.cozinha)).iniciadoEm, processoAntes.iniciadoEm);
      assert.deepEqual(await ambiente.estado(ambiente.nomes.banco), bancoAntes);
      const chamadasAntes = [...acoes];
      await ambiente.iniciarServico("broker");
      await ambiente.aguardar("consumidor Notificações recuperado", async () => await ambiente.status(ambiente.socket, "/ready") === 200);
      await ambiente.aguardar("outbox original publicada após crash", semPendencias);
      assert.deepEqual([...acoes], chamadasAntes);
      assert.deepEqual((await registros()).map(r => r.payload), antes.map(r => r.payload));
      const idsPendentes = new Set(pendentes.map(r => r.eventId));
      verificarMensagens(await consumirStatus(), antes.filter(r => idsPendentes.has(r.eventId)));
      await verificarAlertas(antes);
      assert.deepEqual(await ambiente.estado(ambiente.nomes.notificacoes), notificacoesAntes);
      assert.deepEqual(sockets.map(s => s.id), idsSocket);
      const estabilizado = await bancoCompleto();
      await alterar(preparo, "finalizar");
      await retirar(cancelamento, 0);
      assert.deepEqual(await bancoCompleto(), estabilizado, "Repetição após recuperação não cria evento ou versão extra.");
      assert.equal((await consumirStatus()).length, 0);
      return { eventosPreservados: pendentes.map(r => ({ eventId: r.eventId, loteId: r.loteId, versao: r.versao })),
        snapshotsEOutboxIguaisAposCrash: true, readinessSemBroker: true, cancelamentoPreservado: true,
        semRepeticaoHttpParaRecuperar: true, repeticaoIdempotenteAposRecuperacao: true, alertasDirecionados: true, partidaSemBrokerMs };
    });
    assert.equal(await ambiente.status(ambiente.http, "/ready"), 200);
    assert.equal(await ambiente.status(ambiente.socket, "/ready"), 200);
    assert.equal(alertas[1].length, 0);
    aprovado = true;
  } catch (erro) {
    falha = erro;
    const diagnosticos: Record<string, string> = {};
    for (const nome of [ambiente.nomes.cozinha, ambiente.nomes.notificacoes]) {
      try { diagnosticos[nome] = await ambiente.docker(["logs", "--tail", "60", nome], {}, 10000, true); }
      catch { diagnosticos[nome] = "contêiner ainda não disponível"; }
    }
    ambiente.evidencias.diagnosticos = diagnosticos;
  } finally {
    for (const socket of sockets) socket.disconnect();
    await assinador.close();
    try { await ambiente.limpar(); }
    catch (erro) { aprovado = false; falha ??= erro; }
    await ambiente.gravar(aprovado, falha);
  }
  if (falha) throw new Error(ambiente.mensagemSegura(falha));
});
