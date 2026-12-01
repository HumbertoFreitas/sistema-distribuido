import type { AcaoPreparo, RequisitarCozinha, ServicoCozinha, SnapshotCozinha } from "./types";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const objeto = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object";
const id = (value: unknown): value is string => typeof value === "string" && uuid.test(value);
const inteiro = (value: unknown, minimo: number) => typeof value === "number" && Number.isInteger(value) && value >= minimo && value <= 2147483647;

function snapshot(value: unknown): SnapshotCozinha {
  const invalido = () => new Error("Não foi possível conferir os dados da fila.");
  if (!objeto(value) || ![value.loteId, value.pedidoId, value.garcomId].every(id) ||
      !inteiro(value.mesaNumero, 1) || !inteiro(value.versao, 0) ||
      typeof value.criadoEm !== "string" || !/(Z|\+00:00)$/.test(value.criadoEm) ||
      !Number.isFinite(Date.parse(value.criadoEm)) ||
      !["aguardando_preparacao", "em_preparacao", "pronto", "cancelado"].includes(String(value.status)) ||
      !Array.isArray(value.itens) || !value.itens.length) throw invalido();
  const ids = new Set<string>();
  for (const item of value.itens) {
    if (!objeto(item) || !id(item.id) || ids.has(item.id) ||
        typeof item.nomeProduto !== "string" || !item.nomeProduto.trim() ||
        !inteiro(item.quantidade, 1) || typeof item.removido !== "boolean") throw invalido();
    ids.add(item.id);
  }
  const lote = value as SnapshotCozinha;
  if ((lote.status === "cancelado") === lote.itens.some(item => !item.removido)) throw invalido();
  return lote;
}

export function criarServicoCozinha(requisitar: RequisitarCozinha): ServicoCozinha {
  return {
    async listar(signal) {
      const resposta = await requisitar<unknown>("/api/cozinha/lotes", { signal });
      if (!Array.isArray(resposta)) throw new Error("Não foi possível conferir os dados da fila.");
      const lotes = resposta.map(snapshot);
      if (new Set(lotes.map(lote => lote.loteId)).size !== lotes.length || lotes.some(lote => lote.status === "cancelado")) {
        throw new Error("Não foi possível conferir os dados da fila.");
      }
      return lotes.sort((a, b) => Date.parse(a.criadoEm) - Date.parse(b.criadoEm) || a.loteId.localeCompare(b.loteId));
    },
    async alterar(loteId: string, acao: AcaoPreparo) {
      if (!id(loteId) || !["iniciar", "finalizar"].includes(acao)) throw new Error("Operação inválida.");
      const lote = snapshot(await requisitar<unknown>(`/api/cozinha/lotes/${loteId}/${acao}`, { method: "POST" }));
      if (lote.loteId !== loteId || (acao === "finalizar" ? lote.status !== "pronto" : !["em_preparacao", "pronto"].includes(lote.status))) {
        throw new Error("Não foi possível conferir a alteração do lote.");
      }
      return lote;
    },
  };
}
