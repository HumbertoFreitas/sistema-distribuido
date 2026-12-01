import { useRef, useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Alert } from "@/shared/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogFooter } from "@/shared/components/ui/dialog";
import type { Produto } from "@/shared/types/domain";
import { isApiError } from "@/shared/types/api";
import { formatCentavos, formatCentavosInput, parsePrecoCentavos } from "@/shared/lib/format";
import { deveReconciliarMutacao, filtrarProdutos } from "../model/gerenteDomain";
import { createProduto, updateProduto, deactivateProduto } from "../services/gerenteApi";

type Props = { produtos: Produto[]; onChanged: (message: string) => Promise<void>; onRefresh: () => Promise<void>; onMutationStateChange: (pending: boolean) => void };
export function CardapioTab({ produtos, onChanged, onRefresh, onMutationStateChange }: Props) {
  const [busca, setBusca] = useState("");
  const [modal, setModal] = useState<"form" | "delete" | null>(null);
  const [selected, setSelected] = useState<Produto | null>(null);
  const [nome, setNome] = useState("");
  const [preco, setPreco] = useState("");
  const [disponivel, setDisponivel] = useState(true);
  const [error, setError] = useState("");
  const [invalid, setInvalid] = useState<"nome" | "preco" | null>(null);
  const [rowError, setRowError] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const lock = useRef(false);
  const rows = filtrarProdutos(produtos, busca);
  function open(produto: Produto | null, action: "form" | "delete" = "form") {
    if (lock.current) return;
    setSelected(produto); setNome(produto?.nome ?? ""); setPreco(produto ? formatCentavosInput(produto.precoCentavos) : "");
    setDisponivel(produto?.disponivel ?? true); setError(""); setInvalid(null); setModal(action);
  }
  async function mutate(action: () => Promise<unknown>, message: string, id: string, inModal: boolean) {
    if (lock.current) return;
    lock.current = true; onMutationStateChange(true); setPending(id); setError(""); setRowError("");
    try {
      await action();
      if (inModal) setModal(null);
      await onChanged(message);
    } catch (cause) {
      const message = isApiError(cause) || cause instanceof Error ? cause.message : "Não foi possível salvar o produto.";
      if (inModal) setError(message); else setRowError(message);
      if (deveReconciliarMutacao(cause)) await Promise.allSettled([onRefresh()]);
    } finally { lock.current = false; onMutationStateChange(false); setPending(null); }
  }
  function save() {
    if (lock.current) return;
    if (!nome.trim()) { setInvalid("nome"); setError("Informe o nome do produto."); return; }
    const precoCentavos = parsePrecoCentavos(preco);
    if (precoCentavos === null) { setInvalid("preco"); setError("Informe um preço válido, com até duas casas decimais."); return; }
    setInvalid(null);
    const body = { nome: nome.trim(), precoCentavos, disponivel };
    void mutate(() => selected ? updateProduto(selected.id, body) : createProduto(body), "Produto salvo.", selected?.id ?? "new", true);
  }
  return <section className="min-w-0 space-y-4" aria-label="Cardápio">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="relative w-full sm:max-w-sm"><Search aria-hidden="true" className="absolute top-2 left-3 size-4 text-muted-foreground" /><Input className="pl-9" placeholder="Buscar no cardápio" aria-label="Buscar no cardápio" value={busca} onChange={event => setBusca(event.target.value)} /></div>
      <Button onClick={() => open(null)}>Novo produto</Button>
    </div>
    {rowError && <Alert variant="destructive">{rowError}</Alert>}
    <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
      {produtos.length === 0 ? <div className="space-y-3 p-8 text-center"><p className="font-medium">O cardápio está vazio.</p><p className="text-sm text-muted-foreground">Cadastre o primeiro produto para começar.</p><Button onClick={() => open(null)}>Novo produto</Button></div>
        : rows.length === 0 ? <p className="p-8 text-center">Nenhum produto encontrado. Tente outro nome.</p>
        : <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm">
          <thead className="border-b bg-muted/40"><tr>{["Produto", "Preço", "Disponibilidade", "Ações"].map(label => <th key={label} scope="col" className={`p-4 font-medium ${label === "Preço" ? "text-right" : ""}`}>{label}</th>)}</tr></thead>
          <tbody>{rows.map(p => <tr key={p.id} className="border-b last:border-0">
            <td className="max-w-xs p-4 break-words"><strong>{p.nome}</strong>{!p.ativo && <p className="text-xs text-muted-foreground">Produto desativado</p>}</td>
            <td className="p-4 text-right whitespace-nowrap tabular-nums">{formatCentavos(p.precoCentavos)}</td>
            <td className="p-4"><button type="button" role="switch" aria-checked={p.disponivel} aria-label={`Disponibilidade de ${p.nome}`} disabled={!p.ativo || pending === p.id} className="flex items-center gap-2 rounded-md p-1 disabled:cursor-not-allowed disabled:opacity-50" onClick={() => void mutate(() => updateProduto(p.id, { disponivel: !p.disponivel }), "Disponibilidade atualizada.", p.id, false)}>
              <span aria-hidden="true" className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 ${p.disponivel ? "justify-end bg-success" : "bg-muted-foreground"}`}><span className="size-4 rounded-full bg-white" /></span>{p.disponivel ? "Disponível" : "Indisponível"}
            </button></td>
            <td className="p-4"><div className="flex gap-2"><Button variant="outline" disabled={!p.ativo || pending === p.id} onClick={() => open(p)}>Editar</Button><Button variant="ghost" disabled={!p.ativo || pending === p.id} onClick={() => open(p, "delete")}>Desativar</Button></div></td>
          </tr>)}</tbody>
        </table></div>}
      <p className="border-t px-4 py-3 text-xs text-muted-foreground">Alterações de preço valem para novos itens. Comandas já registradas preservam seu valor.</p>
    </div>
    <Dialog open={modal !== null} onOpenChange={value => { if (!value && !lock.current) setModal(null); }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto" showCloseButton={!pending}>
        <DialogTitle>{modal === "delete" ? "Desativar produto?" : selected ? "Editar produto" : "Novo produto"}</DialogTitle>
        <DialogDescription>{modal === "delete" ? `O produto ${selected?.nome ?? ""} deixará de receber novos pedidos. O histórico das comandas será preservado.` : "Alterações de preço valem para novos itens. Comandas existentes preservam o preço registrado."}</DialogDescription>
        {modal === "form" && <form id="produto-form" className="space-y-4" noValidate onSubmit={event => { event.preventDefault(); save(); }}>
          <div className="space-y-2"><Label htmlFor="produto-nome">Nome do produto</Label><Input id="produto-nome" required value={nome} onChange={event => setNome(event.target.value)} aria-invalid={invalid === "nome"} aria-describedby={error ? "produto-error" : undefined} disabled={!!pending} /></div>
          <div className="space-y-2"><Label htmlFor="produto-preco">Preço (R$)</Label><Input id="produto-preco" required inputMode="decimal" value={preco} onChange={event => setPreco(event.target.value)} aria-invalid={invalid === "preco"} aria-describedby={error ? "produto-error" : undefined} disabled={!!pending} /></div>
          <Label><input type="checkbox" checked={disponivel} onChange={event => setDisponivel(event.target.checked)} disabled={!!pending} />Disponível para novos pedidos</Label>
        </form>}
        {error && <Alert id="produto-error" variant="destructive">{error}</Alert>}
        <DialogFooter><Button variant="outline" disabled={!!pending} onClick={() => setModal(null)}>Voltar</Button>
          {modal === "delete" ? <Button variant="destructive" disabled={!!pending} onClick={() => { if (selected) void mutate(() => deactivateProduto(selected.id), "Produto desativado.", selected.id, true); }}>Desativar</Button>
            : <Button type="submit" form="produto-form" disabled={!!pending}>Salvar produto</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}
