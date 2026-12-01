export type Mesa = {
  id: string;
  numero: number;
  ativa: boolean;
  ocupada: boolean;
  pedidoId: string | null;
};
export type Produto = {
  id: string;
  nome: string;
  precoCentavos: number;
  disponivel: boolean;
  ativo: boolean;
};
export type StatusComanda = "criado" | "aguardando_preparacao" | "em_preparacao" | "pronto" | "entregue" | "finalizado";
export type StatusLotePedido = "aguardando_preparacao" | "em_preparacao" | "pronto" | "cancelado" | "entregue";
export type ItemPedido = {
  id: string;
  produtoId: string;
  nomeProduto: string;
  quantidade: number;
  precoUnitarioCentavos: number;
  loteId: string | null;
  removido: boolean;
};
export type LotePedido = {
  id: string;
  status: StatusLotePedido;
  envioPendente: boolean;
};
export type Pedido = {
  id: string;
  mesaId: string;
  mesaNumero: number;
  garcomId: string;
  status: StatusComanda;
  totalCentavos: number;
  criadoEm: string;
  finalizadoEm: string | null;
  itens: ItemPedido[];
  lotes: LotePedido[];
};
export type PublicConfig = { socketUrl: string };
