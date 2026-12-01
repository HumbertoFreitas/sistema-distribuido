import { useRef, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Alert } from "@/shared/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogFooter } from "@/shared/components/ui/dialog";
import type { Mesa, Pedido } from "@/shared/types/domain";
import { isApiError } from "@/shared/types/api";
import { formatMesaNumero, formatShortId } from "@/shared/lib/format";
import { deveReconciliarMutacao, ordenarMesas, mapearResponsavelPorMesa } from "../model/gerenteDomain";
import { createMesa, updateMesa, deactivateMesa } from "../services/gerenteApi";

export function MesasTab({ mesas, pedidos, onChanged, onRefresh, onMutationStateChange }: { mesas: Mesa[]; pedidos: Pedido[]; onChanged: (message: string) => Promise<void>; onRefresh: () => Promise<void>; onMutationStateChange: (pending: boolean) => void }) {
  const [modal, setModal] = useState<"form" | "delete" | null>(null);
  const [selected, setSelected] = useState<Mesa | null>(null);
  const [numero, setNumero] = useState("");
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [rowError, setRowError] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const lock = useRef(false);
  const responsaveis = mapearResponsavelPorMesa(mesas, pedidos);
  function open(mesa: Mesa | null, action: "form" | "delete" = "form") {
    if (lock.current) return;
    setSelected(mesa); setNumero(mesa ? String(mesa.numero) : ""); setError(""); setInvalid(false); setModal(action);
  }
  async function mutate(action: () => Promise<unknown>, message: string, id: string, inModal: boolean) {
    if (lock.current) return;
    lock.current = true; onMutationStateChange(true); setPending(id); setError(""); setRowError("");
    try { await action(); if (inModal) setModal(null); await onChanged(message); }
    catch (cause) {
      const message = isApiError(cause) || cause instanceof Error ? cause.message : "Não foi possível salvar a mesa.";
      if (inModal) setError(message); else setRowError(message);
      if (deveReconciliarMutacao(cause)) await Promise.allSettled([onRefresh()]);
    } finally { lock.current = false; onMutationStateChange(false); setPending(null); }
  }
  function save() {
    if (lock.current) return;
    const value = Number(numero);
    if (!/^\d+$/.test(numero) || !Number.isInteger(value) || value < 1 || value > 2147483647) { setInvalid(true); setError("Informe um número inteiro entre 1 e 2147483647."); return; }
    setInvalid(false);
    void mutate(() => selected ? updateMesa(selected.id, { numero: value }) : createMesa({ numero: value }), "Mesa salva.", selected?.id ?? "new", true);
  }
  return <section className="min-w-0 space-y-4" aria-label="Mesas">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Mesas do restaurante</h2><Button onClick={() => open(null)}>Nova mesa</Button></div>
    {rowError && <Alert variant="destructive">{rowError}</Alert>}
    <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
      {!mesas.length ? <div className="space-y-3 p-8 text-center"><p className="font-medium">Nenhuma mesa cadastrada.</p><p className="text-sm text-muted-foreground">Cadastre as mesas do restaurante para iniciar os atendimentos.</p><Button onClick={() => open(null)}>Nova mesa</Button></div>
        : <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-sm"><thead className="border-b bg-muted/40"><tr>{["Mesa", "Situação", "Responsável", "Cadastro", "Ações"].map(label => <th scope="col" key={label} className="p-4 font-medium">{label}</th>)}</tr></thead>
          <tbody>{ordenarMesas(mesas).map(mesa => <tr key={mesa.id} className="border-b last:border-0">
            <td className="p-4 font-medium whitespace-nowrap">{formatMesaNumero(mesa.numero)}</td>
            <td className="p-4"><Badge variant="secondary" className={!mesa.ativa ? "" : mesa.ocupada ? "bg-info-subtle text-info" : "bg-success-subtle text-success"}>{!mesa.ativa ? "Inativa" : mesa.ocupada ? "Ocupada" : "Livre"}</Badge></td>
            <td className="p-4" title={mesa.ocupada ? responsaveis.get(mesa.id) : undefined}>{mesa.ocupada && responsaveis.has(mesa.id) ? formatShortId(responsaveis.get(mesa.id)!) : "—"}</td>
            <td className="p-4">{mesa.ativa ? "Ativa" : "Desativada"}</td>
            <td className="p-4"><div className="flex gap-2"><Button variant="outline" disabled={mesa.ocupada || !mesa.ativa || pending === mesa.id} onClick={() => open(mesa)}>Renumerar</Button>
              {mesa.ativa ? <Button variant="ghost" disabled={mesa.ocupada || pending === mesa.id} onClick={() => open(mesa, "delete")}>Desativar</Button> : <Button variant="outline" disabled={pending === mesa.id} onClick={() => void mutate(() => updateMesa(mesa.id, { ativa: true }), "Mesa reativada.", mesa.id, false)}>Reativar</Button>}
            </div></td>
          </tr>)}</tbody></table></div>}
      <p className="border-t px-4 py-3 text-xs text-muted-foreground">Mesas ocupadas só podem ser renumeradas ou desativadas após o encerramento da comanda.</p>
    </div>
    <Dialog open={modal !== null} onOpenChange={value => { if (!value && !lock.current) setModal(null); }}><DialogContent className="max-h-[85dvh] overflow-y-auto" showCloseButton={!pending}>
      <DialogTitle>{modal === "delete" ? "Desativar mesa?" : selected ? "Renumerar mesa" : "Nova mesa"}</DialogTitle>
      <DialogDescription>{modal === "delete" ? `${formatMesaNumero(selected?.numero ?? 0)} está livre e deixará de aparecer para novos atendimentos. O histórico será preservado.` : "Informe um número único para identificar a mesa no restaurante."}</DialogDescription>
      {modal === "form" && <form id="mesa-form" className="space-y-2" noValidate onSubmit={event => { event.preventDefault(); save(); }}><Label htmlFor="mesa-numero">Número da mesa</Label><Input id="mesa-numero" type="number" min={1} max={2147483647} step={1} required value={numero} onChange={event => setNumero(event.target.value)} aria-invalid={invalid} aria-describedby={error ? "mesa-error" : undefined} disabled={!!pending} /></form>}
      {error && <Alert id="mesa-error" variant="destructive">{error}</Alert>}
      <DialogFooter><Button variant="outline" disabled={!!pending} onClick={() => setModal(null)}>Voltar</Button>{modal === "delete" ? <Button variant="destructive" disabled={!!pending} onClick={() => { if (selected) void mutate(() => deactivateMesa(selected.id), "Mesa desativada.", selected.id, true); }}>Desativar</Button> : <Button type="submit" form="mesa-form" disabled={!!pending}>Salvar mesa</Button>}</DialogFooter>
    </DialogContent></Dialog>
  </section>;
}
