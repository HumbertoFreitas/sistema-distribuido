import type { ItemPedido, LotePedido, Mesa, Pedido, Produto } from "@/shared/types/domain";
import type { RequisitarApi, ServicoGarcom } from "./types";

const PREFIXO_LOTE_PENDENTE = "garcom:lote-pendente";

function exigirDados<T>(valor: T | null, mensagem: string): T {
  if (valor === null) {
    throw new Error(mensagem);
  }
  return valor;
}

export function criarServicoGarcom(requisitar: RequisitarApi): ServicoGarcom {
  return {
    async listarMesas(signal) {
      const dados = await requisitar<Mesa[]>("/api/mesas", { signal });
      return Array.isArray(dados) ? dados : [];
    },
    async listarProdutos(signal) {
      const dados = await requisitar<Produto[]>("/api/produtos", { signal });
      return Array.isArray(dados) ? dados : [];
    },
    async obterPedido(pedidoId, signal) {
      return exigirDados(
        await requisitar<Pedido>(`/api/pedidos/${encodeURIComponent(pedidoId)}`, { signal }),
        "Não foi possível carregar a comanda.",
      );
    },
    async abrirPedido(mesaId) {
      return exigirDados(
        await requisitar<Pedido>("/api/pedidos", { method: "POST", data: { mesaId } }),
        "Não foi possível abrir a comanda.",
      );
    },
    async adicionarItem(pedidoId, produtoId, quantidade) {
      return exigirDados(
        await requisitar<ItemPedido>(`/api/pedidos/${encodeURIComponent(pedidoId)}/itens`, {
          method: "POST",
          data: { produtoId, quantidade },
        }),
        "Não foi possível adicionar o item.",
      );
    },
    async retirarItem(pedidoId, itemId) {
      await requisitar<null>(
        `/api/pedidos/${encodeURIComponent(pedidoId)}/itens/${encodeURIComponent(itemId)}`,
        { method: "DELETE" },
      );
    },
    async confirmarLote(pedidoId, loteId) {
      return exigirDados(
        await requisitar<LotePedido>(`/api/pedidos/${encodeURIComponent(pedidoId)}/lotes`, {
          method: "POST",
          data: { loteId },
        }),
        "Não foi possível confirmar o lote.",
      );
    },
    async entregarLote(pedidoId, loteId) {
      return exigirDados(
        await requisitar<LotePedido>(
          `/api/pedidos/${encodeURIComponent(pedidoId)}/lotes/${encodeURIComponent(loteId)}/entregar`,
          { method: "POST" },
        ),
        "Não foi possível registrar a entrega.",
      );
    },
    async encerrarPedido(pedidoId) {
      return exigirDados(
        await requisitar<Pedido>(`/api/pedidos/${encodeURIComponent(pedidoId)}/encerrar`, {
          method: "POST",
        }),
        "Não foi possível encerrar a comanda.",
      );
    },
  };
}

export function gerarLoteId(): string {
  return crypto.randomUUID();
}

function chaveLote(usuarioId: string, pedidoId: string): string {
  return `${PREFIXO_LOTE_PENDENTE}:${usuarioId}:${pedidoId}`;
}

export function lerLotePendente(usuarioId: string, pedidoId: string): string | null {
  try {
    const valor = window.sessionStorage.getItem(chaveLote(usuarioId, pedidoId));
    return valor && valor.trim() ? valor : null;
  } catch {
    return null;
  }
}

export function salvarLotePendente(usuarioId: string, pedidoId: string, loteId: string): void {
  try {
    window.sessionStorage.setItem(chaveLote(usuarioId, pedidoId), loteId);
  } catch {
    // Armazenamento indisponível não interrompe a operação em memória.
  }
}

export function limparLotePendente(usuarioId: string, pedidoId: string): void {
  try {
    window.sessionStorage.removeItem(chaveLote(usuarioId, pedidoId));
  } catch {
    // Ignorar falha de limpeza do storage.
  }
}
