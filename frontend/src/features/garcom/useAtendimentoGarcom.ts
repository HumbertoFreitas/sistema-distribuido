import { useCallback, useEffect, useRef, useState } from "react";
import { isApiError } from "@/shared/types/api";
import type { Mesa, Pedido, Produto } from "@/shared/types/domain";
import {
  gerarLoteId,
  lerLotePendente,
  limparLotePendente,
  salvarLotePendente,
} from "./services";
import type { AlertaGarcom, ConectarAlertas, EstadoAlertas, ServicoGarcom } from "./types";

type EstadoAtendimento = {
  chave: string | null;
  mesas: Mesa[] | null;
  produtos: Produto[];
  pedidoSelecionado: Pedido | null;
  mesaSelecionadaId: string | null;
  atualizando: boolean;
  desatualizado: boolean;
  bloqueado: boolean;
  ocupado: boolean;
  erro: string | null;
  aviso: string | null;
  atualizadoEm: string | null;
  lotePendenteId: string | null;
  confirmacaoIncerta: boolean;
  alertas: AlertaGarcom[];
  alertaStatus: EstadoAlertas;
  alertaMensagem: string | null;
};

type Comandos = {
  atualizarManual: () => Promise<void>;
  selecionarMesa: (mesaId: string) => Promise<void>;
  abrirComanda: (mesaId: string) => Promise<void>;
  adicionarItem: (produtoId: string, quantidade: number) => Promise<void>;
  retirarItem: (itemId: string) => Promise<void>;
  confirmarLote: () => Promise<void>;
  entregarLote: (loteId: string) => Promise<void>;
  encerrarComanda: () => Promise<void>;
  dispensarAlerta: (eventId: string) => void;
  abrirPedidoAlerta: (pedidoId: string) => Promise<void>;
};

function estadoInicial(chave: string | null, temSocket: boolean): EstadoAtendimento {
  return {
    chave,
    mesas: null,
    produtos: [],
    pedidoSelecionado: null,
    mesaSelecionadaId: null,
    atualizando: Boolean(chave),
    desatualizado: false,
    bloqueado: false,
    ocupado: false,
    erro: null,
    aviso: null,
    atualizadoEm: null,
    lotePendenteId: null,
    confirmacaoIncerta: false,
    alertas: [],
    alertaStatus: chave && temSocket ? "conectando" : "desligado",
    alertaMensagem: null,
  };
}

function erroCancelado(erro: unknown): boolean {
  return (
    (erro instanceof DOMException && erro.name === "AbortError") ||
    (isApiError(erro) && erro.code === "CANCELED")
  );
}

function mensagemErro(erro: unknown, padrao: string): string {
  if (isApiError(erro)) {
    return erro.message || padrao;
  }
  if (erro instanceof Error && erro.message) {
    return erro.message;
  }
  return padrao;
}

function sincronizarPendenciaPorPedido(
  usuarioId: string | null,
  pedido: Pedido | null,
  atualLotePendente: string | null,
): { lotePendenteId: string | null; confirmacaoIncerta: boolean } {
  if (!usuarioId || !pedido) {
    return { lotePendenteId: null, confirmacaoIncerta: false };
  }
  const salvo = lerLotePendente(usuarioId, pedido.id) ?? atualLotePendente;
  if (!salvo) {
    return { lotePendenteId: null, confirmacaoIncerta: false };
  }
  const lote = pedido.lotes.find(item => item.id === salvo);
  if (lote && !lote.envioPendente) {
    limparLotePendente(usuarioId, pedido.id);
    return { lotePendenteId: null, confirmacaoIncerta: false };
  }
  return { lotePendenteId: salvo, confirmacaoIncerta: true };
}

export function useAtendimentoGarcom(
  servico: ServicoGarcom,
  chaveSessao: string | null,
  usuarioId: string | null,
  conectarAlertas?: ConectarAlertas,
) {
  const [estado, setEstado] = useState<EstadoAtendimento>(() =>
    estadoInicial(chaveSessao, Boolean(conectarAlertas)),
  );
  const comandoRef = useRef<Comandos | null>(null);

  useEffect(() => {
    let encerrado = false;
    let lendo = false;
    let mutando = false;
    let erroDeMutacao = false;
    let geracaoLeitura = 0;
    let controller: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const eventosVistos = new Set<string>();

    let atual = estadoInicial(chaveSessao, Boolean(conectarAlertas));

    if (!chaveSessao || !usuarioId) {
      comandoRef.current = null;
      return;
    }

    const publicar = (mudancas: Partial<EstadoAtendimento>) => {
      if (encerrado) return;
      atual = { ...atual, ...mudancas };
      setEstado(atual);
    };

    const interromperLeitura = () => {
      clearTimeout(timer);
      geracaoLeitura += 1;
      controller?.abort();
      controller = null;
      lendo = false;
    };

    const tratarAcesso = (erro: unknown): boolean => {
      if (!isApiError(erro) || (erro.status !== 401 && erro.status !== 403)) {
        return false;
      }
      interromperLeitura();
      publicar({
        atualizando: false,
        bloqueado: true,
        ocupado: false,
        erro:
          erro.status === 401
            ? "Sua sessão expirou. Entre novamente para continuar."
            : "Seu perfil não tem permissão para o atendimento.",
      });
      return true;
    };

    const agendar = () => {
      clearTimeout(timer);
      if (!encerrado && !atual.bloqueado && document.visibilityState === "visible") {
        timer = setTimeout(() => {
          void ler();
        }, 3000);
      }
    };

    async function ler(pedidoAlvoId?: string | null) {
      if (
        encerrado ||
        atual.bloqueado ||
        lendo ||
        mutando ||
        document.visibilityState !== "visible"
      ) {
        return;
      }
      clearTimeout(timer);
      lendo = true;
      const numero = ++geracaoLeitura;
      const abort = new AbortController();
      controller = abort;
      publicar({ atualizando: true });

      try {
        const [mesas, produtos] = await Promise.all([
          servico.listarMesas(abort.signal),
          servico.listarProdutos(abort.signal),
        ]);
        if (encerrado || numero !== geracaoLeitura) return;

        const mesaAtual = atual.mesaSelecionadaId
          ? mesas.find(m => m.id === atual.mesaSelecionadaId) ?? null
          : null;
        const alvoPedidoId =
          pedidoAlvoId !== undefined
            ? pedidoAlvoId
            : mesaAtual?.pedidoId ?? atual.pedidoSelecionado?.id ?? null;

        let pedido: Pedido | null = null;
        if (alvoPedidoId) {
          try {
            pedido = await servico.obterPedido(alvoPedidoId, abort.signal);
          } catch (erroPedido) {
            if (erroCancelado(erroPedido)) throw erroPedido;
            if (!isApiError(erroPedido) || erroPedido.status !== 404) {
              throw erroPedido;
            }
          }
        }
        if (encerrado || numero !== geracaoLeitura) return;

        const pendencia = sincronizarPendenciaPorPedido(
          usuarioId,
          pedido,
          atual.lotePendenteId,
        );
        publicar({
          mesas,
          produtos,
          pedidoSelecionado: pedido,
          mesaSelecionadaId: pedido ? pedido.mesaId : mesaAtual?.id ?? null,
          desatualizado: false,
          erro: erroDeMutacao ? atual.erro : null,
          atualizadoEm: new Date().toISOString(),
          lotePendenteId: pendencia.lotePendenteId,
          confirmacaoIncerta: pendencia.confirmacaoIncerta,
        });
      } catch (erro) {
        if (encerrado || numero !== geracaoLeitura || erroCancelado(erro)) return;
        if (!tratarAcesso(erro)) {
          publicar({
            desatualizado: atual.mesas !== null,
            ...(!erroDeMutacao || !atual.erro
              ? {
                  erro: "Não foi possível atualizar os dados. Confira a conexão antes de repetir ações.",
                }
              : {}),
          });
        }
      } finally {
        if (!encerrado && numero === geracaoLeitura) {
          lendo = false;
          controller = null;
          publicar({ atualizando: false });
          agendar();
        }
      }
    }

    async function executarMutacao(fn: () => Promise<void>) {
      if (encerrado || atual.bloqueado || mutando) return;
      mutando = true;
      erroDeMutacao = false;
      interromperLeitura();
      publicar({ ocupado: true, atualizando: false, erro: null, aviso: null });
      try {
        await fn();
      } catch (erro) {
        erroDeMutacao = true;
        if (!encerrado) {
          tratarAcesso(erro);
        }
      } finally {
        mutando = false;
        if (!encerrado && !atual.bloqueado) {
          publicar({ ocupado: false });
          await ler();
        }
      }
    }

    comandoRef.current = {
      async atualizarManual() {
        if (encerrado || atual.bloqueado || mutando) return;
        erroDeMutacao = false;
        interromperLeitura();
        await ler();
      },
      async selecionarMesa(mesaId: string) {
        if (encerrado || atual.bloqueado || mutando) return;
        erroDeMutacao = false;
        interromperLeitura();
        const mesa = atual.mesas?.find(m => m.id === mesaId) ?? null;
        const pendencia =
          usuarioId && mesa?.pedidoId ? lerLotePendente(usuarioId, mesa.pedidoId) : null;
        publicar({
          mesaSelecionadaId: mesaId,
          pedidoSelecionado:
            atual.pedidoSelecionado?.mesaId === mesaId ? atual.pedidoSelecionado : null,
          lotePendenteId: pendencia,
          confirmacaoIncerta: Boolean(pendencia),
          aviso: null,
          erro: null,
        });
        await ler(mesa?.pedidoId ?? null);
      },
      async abrirComanda(mesaId: string) {
        await executarMutacao(async () => {
          try {
            const pedido = await servico.abrirPedido(mesaId);
            publicar({
              mesaSelecionadaId: pedido.mesaId,
              pedidoSelecionado: pedido,
              lotePendenteId: null,
              confirmacaoIncerta: false,
              aviso: `Comanda da mesa ${pedido.mesaNumero} aberta.`,
            });
          } catch (erro) {
            const incerto =
              isApiError(erro) && (erro.status === 503 || erro.status === null);
            publicar({
              erro: incerto
                ? "Não foi possível confirmar se a comanda foi aberta. A lista será reconsultada."
                : mensagemErro(erro, "Não foi possível abrir a comanda."),
            });
            throw erro;
          }
        });
      },
      async adicionarItem(produtoId: string, quantidade: number) {
        const pedidoAtual = atual.pedidoSelecionado;
        if (!pedidoAtual || atual.confirmacaoIncerta) return;
        await executarMutacao(async () => {
          try {
            const item = await servico.adicionarItem(pedidoAtual.id, produtoId, quantidade);
            publicar({
              aviso: `${item.quantidade}x ${item.nomeProduto} adicionado ao rascunho.`,
            });
          } catch (erro) {
            const incerto =
              isApiError(erro) && (erro.status === 503 || erro.status === null);
            publicar({
              erro: incerto
                ? "Inclusão com resultado incerto. Confira os itens da comanda antes de repetir."
                : mensagemErro(erro, "Não foi possível adicionar o item."),
            });
            throw erro;
          }
        });
      },
      async retirarItem(itemId: string) {
        const pedidoAtual = atual.pedidoSelecionado;
        if (!pedidoAtual) return;
        await executarMutacao(async () => {
          try {
            await servico.retirarItem(pedidoAtual.id, itemId);
            publicar({ aviso: "Item retirado da comanda." });
          } catch (erro) {
            publicar({ erro: mensagemErro(erro, "Não foi possível retirar o item.") });
            throw erro;
          }
        });
      },
      async confirmarLote() {
        const pedidoAtual = atual.pedidoSelecionado;
        if (!pedidoAtual || !usuarioId) return;

        const loteIdExistente =
          lerLotePendente(usuarioId, pedidoAtual.id) ?? atual.lotePendenteId;
        const loteId = loteIdExistente ?? gerarLoteId();
        salvarLotePendente(usuarioId, pedidoAtual.id, loteId);
        publicar({ lotePendenteId: loteId, confirmacaoIncerta: true });

        await executarMutacao(async () => {
          try {
            const lote = await servico.confirmarLote(pedidoAtual.id, loteId);
            if (!lote.envioPendente) {
              limparLotePendente(usuarioId, pedidoAtual.id);
              publicar({
                lotePendenteId: null,
                confirmacaoIncerta: false,
                aviso: "Lote enviado à cozinha.",
              });
            } else {
              publicar({
                lotePendenteId: loteId,
                confirmacaoIncerta: true,
                aviso: "Lote gravado com envio pendente. Você pode reenviar usando o mesmo lote.",
              });
            }
          } catch (erro) {
            if (isApiError(erro) && (erro.status === 400 || erro.status === 409)) {
              limparLotePendente(usuarioId, pedidoAtual.id);
              publicar({
                lotePendenteId: null,
                confirmacaoIncerta: false,
                erro: erro.message,
              });
            } else {
              publicar({
                lotePendenteId: loteId,
                confirmacaoIncerta: true,
                erro: mensagemErro(
                  erro,
                  "Falha ao confirmar envio à cozinha. Use 'Tentar reenvio do lote' sem criar novo lote.",
                ),
              });
            }
            throw erro;
          }
        });
      },
      async entregarLote(loteId: string) {
        const pedidoAtual = atual.pedidoSelecionado;
        if (!pedidoAtual) return;
        await executarMutacao(async () => {
          try {
            await servico.entregarLote(pedidoAtual.id, loteId);
            publicar({ aviso: "Entrega do lote registrada." });
          } catch (erro) {
            publicar({ erro: mensagemErro(erro, "Não foi possível registrar a entrega.") });
            throw erro;
          }
        });
      },
      async encerrarComanda() {
        const pedidoAtual = atual.pedidoSelecionado;
        if (!pedidoAtual) return;
        await executarMutacao(async () => {
          try {
            const finalizado = await servico.encerrarPedido(pedidoAtual.id);
            limparLotePendente(usuarioId, pedidoAtual.id);
            publicar({
              pedidoSelecionado: finalizado,
              lotePendenteId: null,
              confirmacaoIncerta: false,
              aviso: `Comanda da mesa ${finalizado.mesaNumero} encerrada.`,
            });
          } catch (erro) {
            publicar({ erro: mensagemErro(erro, "Não foi possível encerrar a comanda.") });
            throw erro;
          }
        });
      },
      dispensarAlerta(eventId: string) {
        publicar({
          alertas: atual.alertas.filter(item => item.eventId !== eventId),
        });
      },
      async abrirPedidoAlerta(pedidoId: string) {
        if (encerrado || atual.bloqueado || mutando) return;
        erroDeMutacao = false;
        interromperLeitura();
        const mesa = atual.mesas?.find(m => m.pedidoId === pedidoId) ?? null;
        publicar({ mesaSelecionadaId: mesa?.id ?? atual.mesaSelecionadaId });
        await ler(pedidoId);
      },
    };

    const aoMudarVisibilidade = () => {
      if (document.visibilityState === "visible") {
        void ler();
      } else {
        interromperLeitura();
      }
    };
    document.addEventListener("visibilitychange", aoMudarVisibilidade);

    let desconectarSocket: (() => void) | undefined;
    if (conectarAlertas) {
      desconectarSocket = conectarAlertas(
        alerta => {
          if (encerrado || eventosVistos.has(alerta.eventId)) return;
          eventosVistos.add(alerta.eventId);
          publicar({
            alertas: [{ ...alerta, recebidoEm: Date.now() }, ...atual.alertas].slice(0, 8),
          });
          void ler();
        },
        () => {
          if (encerrado) return;
          publicar({ alertaStatus: "conectado", alertaMensagem: null });
          void ler();
        },
        mensagem => {
          if (encerrado) return;
          publicar({ alertaStatus: "indisponivel", alertaMensagem: mensagem });
        },
      );
    }

    queueMicrotask(() => {
      if (!encerrado) void ler();
    });

    return () => {
      encerrado = true;
      comandoRef.current = null;
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
      interromperLeitura();
      desconectarSocket?.();
      eventosVistos.clear();
    };
  }, [servico, chaveSessao, usuarioId, conectarAlertas]);

  const selecionarMesa = useCallback(async (mesaId: string) => {
    await comandoRef.current?.selecionarMesa(mesaId);
  }, []);
  const atualizarAgora = useCallback(async () => {
    await comandoRef.current?.atualizarManual();
  }, []);
  const abrirComanda = useCallback(async (mesaId: string) => {
    await comandoRef.current?.abrirComanda(mesaId);
  }, []);
  const adicionarItem = useCallback(async (produtoId: string, quantidade: number) => {
    await comandoRef.current?.adicionarItem(produtoId, quantidade);
  }, []);
  const retirarItem = useCallback(async (itemId: string) => {
    await comandoRef.current?.retirarItem(itemId);
  }, []);
  const confirmarLote = useCallback(async () => {
    await comandoRef.current?.confirmarLote();
  }, []);
  const entregarLote = useCallback(async (loteId: string) => {
    await comandoRef.current?.entregarLote(loteId);
  }, []);
  const encerrarComanda = useCallback(async () => {
    await comandoRef.current?.encerrarComanda();
  }, []);
  const dispensarAlerta = useCallback((eventId: string) => {
    comandoRef.current?.dispensarAlerta(eventId);
  }, []);
  const abrirPedidoAlerta = useCallback(async (pedidoId: string) => {
    await comandoRef.current?.abrirPedidoAlerta(pedidoId);
  }, []);

  const estadoVisivel =
    estado.chave === chaveSessao
      ? estado
      : estadoInicial(chaveSessao, Boolean(conectarAlertas));

  return {
    estado: estadoVisivel,
    selecionarMesa,
    atualizarAgora,
    abrirComanda,
    adicionarItem,
    retirarItem,
    confirmarLote,
    entregarLote,
    encerrarComanda,
    dispensarAlerta,
    abrirPedidoAlerta,
  };
}
