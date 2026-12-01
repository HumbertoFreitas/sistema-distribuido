import { api } from "@/shared/services/api";
import type { Mesa, Pedido, Produto } from "@/shared/types/domain";

type ProdutoBody = { nome: string; precoCentavos: number; disponivel: boolean };
async function required<T>(request: Promise<T | null>): Promise<T> {
  const result = await request;
  if (result === null) throw new Error("O servidor retornou uma resposta vazia.");
  return result;
}
function ensureFields(body: object): void {
  if (!Object.values(body).some(value => value !== undefined)) throw new Error("Informe ao menos um campo para atualizar.");
}
export function listProdutos(signal?: AbortSignal): Promise<Produto[]> { return required(api<Produto[]>("/api/produtos", { signal })); }
export function createProduto(body: ProdutoBody): Promise<Produto> { return required(api<Produto>("/api/produtos", { method: "POST", data: body })); }
export function updateProduto(id: string, body: Partial<ProdutoBody>): Promise<Produto> {
  ensureFields(body);
  return required(api<Produto>(`/api/produtos/${encodeURIComponent(id)}`, { method: "PATCH", data: body }));
}
export async function deactivateProduto(id: string): Promise<void> { await api(`/api/produtos/${encodeURIComponent(id)}`, { method: "DELETE" }); }
export function listMesas(signal?: AbortSignal): Promise<Mesa[]> { return required(api<Mesa[]>("/api/mesas", { signal })); }
export function createMesa(body: { numero: number }): Promise<Mesa> { return required(api<Mesa>("/api/mesas", { method: "POST", data: body })); }
export function updateMesa(id: string, body: { numero?: number; ativa?: boolean }): Promise<Mesa> {
  ensureFields(body);
  return required(api<Mesa>(`/api/mesas/${encodeURIComponent(id)}`, { method: "PATCH", data: body }));
}
export async function deactivateMesa(id: string): Promise<void> { await api(`/api/mesas/${encodeURIComponent(id)}`, { method: "DELETE" }); }
export function listPedidos(signal?: AbortSignal): Promise<Pedido[]> { return required(api<Pedido[]>("/api/pedidos", { signal })); }
export function getPedido(id: string, signal?: AbortSignal): Promise<Pedido> { return required(api<Pedido>(`/api/pedidos/${encodeURIComponent(id)}`, { signal })); }
export function encerrarPedido(id: string): Promise<Pedido> { return required(api<Pedido>(`/api/pedidos/${encodeURIComponent(id)}/encerrar`, { method: "POST" })); }
