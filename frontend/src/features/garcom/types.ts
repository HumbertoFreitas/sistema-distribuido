import type { AxiosRequestConfig } from "axios";
import type { AlertaPronto } from "@/shared/types/alertas";
import type { ItemPedido, LotePedido, Mesa, Pedido, Produto } from "@/shared/types/domain";

export type RequisitarApi = <T>(
  path: string,
  options?: Pick<AxiosRequestConfig, "method" | "data" | "params" | "signal" | "timeout">,
) => Promise<T | null>;

export type ServicoGarcom = {
  listarMesas(signal?: AbortSignal): Promise<Mesa[]>;
  listarProdutos(signal?: AbortSignal): Promise<Produto[]>;
  obterPedido(pedidoId: string, signal?: AbortSignal): Promise<Pedido>;
  abrirPedido(mesaId: string): Promise<Pedido>;
  adicionarItem(pedidoId: string, produtoId: string, quantidade: number): Promise<ItemPedido>;
  retirarItem(pedidoId: string, itemId: string): Promise<void>;
  confirmarLote(pedidoId: string, loteId: string): Promise<LotePedido>;
  entregarLote(pedidoId: string, loteId: string): Promise<LotePedido>;
  encerrarPedido(pedidoId: string): Promise<Pedido>;
};

export type AlertaGarcom = AlertaPronto & {
  recebidoEm: number;
};

export type EstadoAlertas = "conectando" | "conectado" | "indisponivel" | "desligado";

export type ConectarAlertas = (
  onPronto: (alerta: AlertaPronto) => void,
  onReconectar: () => void,
  onIndisponivel?: (mensagem: string) => void,
) => () => void;
