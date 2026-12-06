import { useEffect, useRef, useState } from "react";
import { Alert } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/shared/components/ui/dialog";
import type { ItemPedido, Pedido, StatusLotePedido } from "@/shared/types/domain";
import { isApiError } from "@/shared/types/api";
import { formatCentavos, formatHora, formatMesaNumero, formatShortUuid } from "@/shared/lib/format";
import { deveReconciliarMutacao, calcularResumoComandas, getMotivosBloqueioEncerramento, isComandaElegivelEncerramento, ordenarComandas } from "../model/gerenteDomain";
import { encerrarPedido, getPedido } from "../services/gerenteApi";

const statusLote: Record<StatusLotePedido, { label: string; color: string }> = {
  aguardando_preparacao: { label: "Aguardando", color: "bg-warning-subtle text-warning" },
  em_preparacao: { label: "Em preparo", color: "bg-info-subtle text-info" },
  pronto: { label: "Pronto", color: "bg-success-subtle text-success" },
  entregue: { label: "Entregue", color: "" }, cancelado: { label: "Cancelado", color: "" },
};
function Itens({ itens }: { itens: ItemPedido[] }) {
  return <ul className="space-y-2">{itens.map(item => <li key={item.id} className="flex justify-between gap-4 text-sm"><span className="min-w-0 break-words">{item.quantidade}x {item.nomeProduto}</span><span className="shrink-0 tabular-nums">{formatCentavos(item.quantidade * item.precoUnitarioCentavos)}</span></li>)}</ul>;
}
export function ComandasTab({ pedidos, onChanged, onRefresh, onMutationStateChange }: { pedidos: Pedido[]; onChanged: (message: string) => Promise<void>; onRefresh: () => Promise<void>; onMutationStateChange: (pending: boolean) => void }) {
  const resumo = calcularResumoComandas(pedidos);
  const [selected, setSelected] = useState<Pedido | null>(null);
  const [modal, setModal] = useState<"detail" | "confirm" | "blocked" | null>(null);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const requestId = useRef(0);
  useEffect(() => () => { requestId.current++; controller.current?.abort(); }, []);
  function close() { if (lock.current) return; requestId.current++; controller.current?.abort(); setModal(null); }
  async function open(pedido: Pedido) {
    if (lock.current) return;
    controller.current?.abort();
    const abort = new AbortController(); controller.current = abort;
    const id = ++requestId.current;
    setSelected(pedido); setModal("detail"); setError(""); setLoading(true);
    try { const detail = await getPedido(pedido.id, abort.signal); if (id === requestId.current && !abort.signal.aborted) setSelected(detail); }
    catch (cause) { if (id === requestId.current && !abort.signal.aborted) setError(isApiError(cause) || cause instanceof Error ? cause.message : "Não foi possível consultar a comanda."); }
    finally { if (id === requestId.current) setLoading(false); }
  }
  async function encerrar() {
    if (!selected || lock.current || !isComandaElegivelEncerramento(selected)) return;
    lock.current = true; onMutationStateChange(true); setPending(true); setError("");
    try { await encerrarPedido(selected.id); setModal(null); await onChanged("Comanda encerrada e mesa liberada."); }
    catch (cause) {
      setError(isApiError(cause) || cause instanceof Error ? cause.message : "Não foi possível encerrar a comanda.");
      if (deveReconciliarMutacao(cause)) {
        const [, detail] = await Promise.allSettled([onRefresh(), getPedido(selected.id)]);
        if (detail.status === "fulfilled") {
          setSelected(detail.value);
          if (!isComandaElegivelEncerramento(detail.value)) setModal("detail");
        } else {
          setSelected(null);
          setModal("detail");
        }
      }
    }
    finally { lock.current = false; onMutationStateChange(false); setPending(false); }
  }
  const rascunhos = selected?.itens.filter(item => item.loteId === null && !item.removido) ?? [];
  return <section className="min-w-0 space-y-5" aria-label="Comandas">
    <div className="flex flex-wrap gap-x-8 gap-y-3 text-sm tabular-nums"><p><strong>{resumo.abertas}</strong> comandas abertas</p><p><strong>{resumo.finalizadas}</strong> comandas finalizadas</p><p><strong>{formatCentavos(resumo.totalFinalizadasCentavos)}</strong> valor das contas fechadas</p></div>
    <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4"><h2 className="font-semibold">Comandas do atendimento</h2><Badge variant="secondary">{pedidos.length} registros</Badge></div>
      {!pedidos.length ? <div className="space-y-2 p-8 text-center"><p className="font-medium">Nenhuma comanda neste atendimento.</p><p className="text-sm text-muted-foreground">As comandas abertas e finalizadas aparecerão aqui.</p></div> : <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm">
        <thead className="border-b bg-muted/40"><tr>{["Mesa", "Responsável", "Abertura", "Situação", "Total", "Ação"].map(label => <th scope="col" key={label} className={`p-4 font-medium ${label === "Total" ? "text-right" : ""}`}>{label}</th>)}</tr></thead>
        <tbody>{ordenarComandas(pedidos).map(pedido => {
          const finalizada = pedido.status === "finalizado";
          const elegivel = isComandaElegivelEncerramento(pedido);
          return <tr key={pedido.id} className="border-b last:border-0"><td className="p-4 font-medium whitespace-nowrap">{formatMesaNumero(pedido.mesaNumero)}</td><td className="p-4" title={pedido.garcomId}>{formatShortUuid(pedido.garcomId)}</td><td className="p-4 tabular-nums">{formatHora(pedido.criadoEm)}</td>
            <td className="p-4"><Badge variant="secondary" className={finalizada ? "" : elegivel ? "bg-success-subtle text-success" : "bg-info-subtle text-info"}>{finalizada ? "Finalizada" : elegivel ? "Tudo entregue" : "Em atendimento"}</Badge></td><td className="p-4 text-right whitespace-nowrap tabular-nums">{formatCentavos(pedido.totalCentavos)}</td><td className="p-4"><Button variant="outline" onClick={() => void open(pedido)}>Ver comanda</Button></td></tr>;
        })}</tbody>
      </table></div>}
      <p className="border-t px-4 py-3 text-xs text-muted-foreground">A gerência consulta todas as comandas e encerra apenas as que não têm pendências.</p>
    </div>
    <Dialog open={modal !== null} onOpenChange={value => { if (!value) close(); }}><DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg" showCloseButton={!pending}>
      <DialogTitle>{modal === "blocked" ? "Ainda há pendências" : modal === "confirm" ? "Encerrar comanda?" : `Comanda · ${formatMesaNumero(selected?.mesaNumero ?? 0)}`}</DialogTitle>
      <DialogDescription>{modal === "detail" && selected ? `Responsável ${formatShortUuid(selected.garcomId)} · Abertura ${formatHora(selected.criadoEm)}` : modal === "confirm" && selected ? `${formatMesaNumero(selected.mesaNumero)} · ${formatCentavos(selected.totalCentavos)}. Ao encerrar, a mesa será liberada.` : "O encerramento exige que todos os itens tenham sido enviados e todos os lotes estejam entregues ou cancelados."}</DialogDescription>
      {loading && <p role="status">Carregando comanda…</p>}
      {error && <Alert variant="destructive">{error}</Alert>}
      {selected && modal === "detail" && !loading && <div className="space-y-5">
        {selected.lotes.map((lote, index) => <section key={lote.id} className="space-y-3 rounded-lg border p-3"><div className="flex flex-wrap items-center gap-2"><h3 className="font-medium">Lote {index + 1}</h3><Badge variant="secondary" className={statusLote[lote.status].color}>{statusLote[lote.status].label}</Badge>{lote.envioPendente && <Badge variant="secondary" className="bg-warning-subtle text-warning">Envio pendente</Badge>}</div><Itens itens={selected.itens.filter(item => item.loteId === lote.id && !item.removido)} /></section>)}
        {rascunhos.length > 0 && <section className="space-y-3"><h3 className="font-medium">Novos itens</h3><Itens itens={rascunhos} /></section>}
        <p className="flex justify-between gap-3 border-t pt-4 font-semibold"><span>Total da comanda</span><span className="tabular-nums">{formatCentavos(selected.totalCentavos)}</span></p>
      </div>}
      {selected && modal === "blocked" && <ul className="list-disc space-y-2 pl-5 text-sm">{getMotivosBloqueioEncerramento(selected).map(motivo => <li key={motivo}>{motivo}</li>)}</ul>}
      <DialogFooter><Button variant="outline" disabled={pending} onClick={() => { if (modal === "detail") close(); else { setError(""); setModal("detail"); } }}>Voltar</Button>
        {modal === "detail" && selected && selected.status !== "finalizado" && <Button disabled={loading || !!error} onClick={() => { setError(""); setModal(isComandaElegivelEncerramento(selected) ? "confirm" : "blocked"); }}>Encerrar comanda</Button>}
        {modal === "confirm" && <Button disabled={pending || !selected || !isComandaElegivelEncerramento(selected)} onClick={() => void encerrar()}>Encerrar e liberar mesa</Button>}
      </DialogFooter>
    </DialogContent></Dialog>
  </section>;
}
