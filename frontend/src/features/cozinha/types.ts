export type EstadoPreparo = "aguardando_preparacao" | "em_preparacao" | "pronto" | "cancelado";
export type AcaoPreparo = "iniciar" | "finalizar";

export type SnapshotCozinha = {
  loteId: string;
  pedidoId: string;
  mesaNumero: number;
  garcomId: string;
  status: EstadoPreparo;
  versao: number;
  criadoEm: string;
  itens: { id: string; nomeProduto: string; quantidade: number; removido: boolean }[];
};

export type ServicoCozinha = {
  listar(signal: AbortSignal): Promise<SnapshotCozinha[]>;
  alterar(loteId: string, acao: AcaoPreparo): Promise<SnapshotCozinha>;
};

// Compatível com o api<T> comum de P3; a feature não conhece token, host ou Axios.
export type RequisitarCozinha = <T>(
  path: string,
  options?: { method?: "GET" | "POST"; signal?: AbortSignal },
) => Promise<T | null>;
