import { isApiError } from "@/shared/types/api";
import type { Mesa, Pedido, Produto } from "@/shared/types/domain";

const aberta = (pedido: Pedido) => pedido.status !== "finalizado";
export function getMotivosBloqueioEncerramento(pedido: Pedido): string[] {
  const motivos: string[] = [];
  if (!aberta(pedido)) motivos.push("A comanda não está aberta.");
  if (pedido.itens.some(item => item.loteId === null && !item.removido)) motivos.push("Há rascunhos não enviados para a cozinha.");
  if (pedido.lotes.some(lote => lote.envioPendente)) motivos.push("Há lotes com envio pendente.");
  if (pedido.lotes.some(lote => lote.status !== "entregue" && lote.status !== "cancelado")) motivos.push("Há lotes ainda em andamento. Aguarde a entrega ou o cancelamento.");
  return motivos;
}
export function isComandaElegivelEncerramento(pedido: Pedido): boolean { return getMotivosBloqueioEncerramento(pedido).length === 0; }
export function calcularResumoComandas(pedidos: Pedido[]): { abertas: number; finalizadas: number; totalFinalizadasCentavos: number } {
  return pedidos.reduce((resumo, pedido) => {
    if (aberta(pedido)) resumo.abertas++;
    if (pedido.status === "finalizado") { resumo.finalizadas++; resumo.totalFinalizadasCentavos += pedido.totalCentavos; }
    return resumo;
  }, { abertas: 0, finalizadas: 0, totalFinalizadasCentavos: 0 });
}
export function ordenarComandas(pedidos: Pedido[]): Pedido[] {
  const data = (p: Pedido) => new Date(aberta(p) ? p.criadoEm : p.finalizadoEm ?? p.criadoEm).getTime();
  return [...pedidos].sort((a, b) => Number(aberta(b)) - Number(aberta(a)) || data(b) - data(a));
}
export function filtrarProdutos(produtos: Produto[], busca: string): Produto[] {
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  return produtos.filter(produto => produto.nome.toLocaleLowerCase("pt-BR").includes(termo));
}
export function ordenarMesas(mesas: Mesa[]): Mesa[] { return [...mesas].sort((a, b) => a.numero - b.numero); }
export function mapearResponsavelPorMesa(mesas: Mesa[], pedidos: Pedido[]): Map<string, string> {
  const mapa = new Map<string, string>();
  for (const mesa of mesas) {
    const pedido = pedidos.find(p => aberta(p) && p.id === mesa.pedidoId) ?? pedidos.find(p => aberta(p) && p.mesaId === mesa.id);
    if (pedido) mapa.set(mesa.id, pedido.garcomId);
  }
  return mapa;
}

export function deveReconciliarMutacao(cause: unknown): boolean {
  return isApiError(cause) && (cause.status === 409 || cause.status === 503 || cause.code === "TIMEOUT" || cause.code === "NETWORK_ERROR");
}
