import { useEffect, useId, useRef } from "react";
import { ArrowRight, Check, Clock3, Info, RefreshCw } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { useFilaCozinha } from "./useFilaCozinha";
import type { ServicoCozinha, SnapshotCozinha } from "./types";

const hora = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const instante = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium" });
const colunas = [
  { status: "aguardando_preparacao", titulo: "Aguardando", cor: "text-warning", fundo: "bg-warning", vazio: "Nenhum lote na espera." },
  { status: "em_preparacao", titulo: "Em preparo", cor: "text-info", fundo: "bg-info", vazio: "Nenhum lote em preparo." },
  { status: "pronto", titulo: "Prontos", cor: "text-success", fundo: "bg-success", vazio: "Nenhum preparo concluído." },
] as const;

export type PainelCozinhaProps = {
  servico: ServicoCozinha;
  /** Identificador opaco da sessão validada, renovado na troca de sessão; null limpa a fila. */
  chaveSessao: string | null;
};

export function PainelCozinha({ servico, chaveSessao }: PainelCozinhaProps) {
  const fila = useFilaCozinha(servico, chaveSessao);
  const baseId = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const titulos = useRef(new Map<string, HTMLHeadingElement>());
  useEffect(() => {
    if (fila.foco && chaveSessao && !fila.bloqueado) {
      (titulos.current.get(fila.foco.loteId) ?? titulo.current)?.focus();
    }
  }, [fila.foco, chaveSessao, fila.bloqueado]);

  if (!chaveSessao) return <p className="p-6 text-muted-foreground">Valide sua sessão para acessar a cozinha.</p>;
  const lotes = fila.lotes ?? [];
  const bloqueado = fila.bloqueado || fila.desatualizado || fila.mutacao !== null;
  const contexto = (lote: SnapshotCozinha) => `mesa ${String(lote.mesaNumero).padStart(2, "0")}, confirmado em ${instante.format(new Date(lote.criadoEm))}`;

  return <section aria-labelledby={`${baseId}-titulo`} className="mx-auto w-full max-w-[1600px] p-4 sm:p-8">
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 id={`${baseId}-titulo`} ref={titulo} tabIndex={-1} className="text-2xl font-semibold tracking-tight">Fila de preparo</h1>
        <p className="mt-1 text-sm text-muted-foreground">Cada lote no seu tempo. Cada mesa bem atendida.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {fila.atualizadoEm && <span className="text-xs text-muted-foreground">
          {fila.desatualizado ? "Visão desatualizada" : "Atualizado"} às <time dateTime={fila.atualizadoEm}>{hora.format(new Date(fila.atualizadoEm))}</time>
        </span>}
        <Button variant="outline" disabled={fila.atualizando || fila.mutacao !== null || fila.bloqueado} onClick={fila.atualizar}>
          <RefreshCw aria-hidden="true" />{fila.atualizando ? "Atualizando…" : "Atualizar"}
        </Button>
      </div>
    </header>

    {fila.erro && <Alert variant="destructive" className="mb-5">
      <Info aria-hidden="true" />
      <AlertTitle>{fila.bloqueado ? "Acesso interrompido" : fila.desatualizado ? "Visão desatualizada" : "Fila indisponível"}</AlertTitle>
      <AlertDescription>{fila.erro}</AlertDescription>
    </Alert>}
    <p role="status" aria-atomic="true" className={fila.aviso ? "mb-5 rounded-lg border bg-card px-4 py-3 text-sm" : "sr-only"}>{fila.aviso}</p>

    {!fila.bloqueado && <div aria-busy={fila.lotes === null && fila.atualizando}>
      {fila.lotes === null && fila.atualizando ? <>
        <p className="mb-4 text-sm text-muted-foreground">Carregando fila de preparo…</p>
        <div aria-hidden="true" className="grid gap-5 lg:grid-cols-3">
          {[0, 1, 2].map(i => <div key={i} className="h-56 rounded-xl border bg-card p-5">
            <div className="mb-5 h-6 w-28 rounded bg-muted" />
            <div className="mb-3 h-4 w-3/4 rounded bg-muted" /><div className="h-4 w-1/2 rounded bg-muted" />
          </div>)}
        </div>
      </> : fila.lotes !== null && <>
        {lotes.length === 0 && <p className="mb-5 rounded-xl border bg-card px-5 py-6 text-sm">Nenhum lote na fila. Os próximos lotes confirmados aparecerão aqui.</p>}
        <div className="grid items-start gap-6 lg:grid-cols-3">
          {colunas.map(coluna => {
            const itens = lotes.filter(lote => lote.status === coluna.status);
            return <section key={coluna.status} aria-labelledby={`${baseId}-${coluna.status}`}>
              <h2 id={`${baseId}-${coluna.status}`} className="mb-4 flex items-center gap-2 text-sm font-semibold">
                <span aria-hidden="true" className={`size-2 rounded-full ${coluna.fundo}`} />
                {coluna.titulo}<Badge variant="secondary" className="tabular-nums">{itens.length}</Badge>
              </h2>
              {coluna.status === "pronto" && <p className="mb-4 text-xs text-muted-foreground">Histórico de preparo. A entrega é registrada pelo garçom.</p>}
              {itens.length ? <ol role="list" className="space-y-4">
                {itens.map(lote => <li key={lote.loteId}>
                  <article className="min-w-0 rounded-xl border bg-card p-5">
                    <header className="mb-4 flex items-start justify-between gap-3 border-b pb-4">
                      <div className="min-w-0">
                        <h3 ref={elemento => { if (elemento) titulos.current.set(lote.loteId, elemento); else titulos.current.delete(lote.loteId); }} tabIndex={-1} className="text-xl font-semibold tracking-tight">Mesa {String(lote.mesaNumero).padStart(2, "0")}</h3>
                        <p className="mt-1 text-xs text-muted-foreground">Lote confirmado às {hora.format(new Date(lote.criadoEm))}</p>
                      </div>
                      <time dateTime={lote.criadoEm} aria-label={`Confirmado em ${instante.format(new Date(lote.criadoEm))}`} className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                        <Clock3 aria-hidden="true" className="size-3.5" />{hora.format(new Date(lote.criadoEm))}
                      </time>
                    </header>
                    <ul role="list" className="space-y-3">
                      {lote.itens.map(item => <li key={item.id} className="flex items-start gap-3 text-sm">
                        <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs tabular-nums">{item.quantidade}×</span>
                        <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                          <span className={item.removido ? "text-muted-foreground line-through" : ""}>{item.nomeProduto}</span>
                          {item.removido && <span className="ml-2 text-xs text-muted-foreground">Retirado</span>}
                        </span>
                      </li>)}
                    </ul>
                    <footer className="mt-5 border-t pt-4">
                      {lote.status === "pronto" ? <p className="flex min-h-10 items-center justify-center gap-2 text-sm text-success"><Check aria-hidden="true" className="size-4" />Preparo concluído</p> : <Button
                        variant={lote.status === "em_preparacao" ? "default" : "outline"}
                        className="w-full" disabled={bloqueado}
                        aria-label={`${lote.status === "em_preparacao" ? "Marcar como pronto" : "Iniciar preparo"} da ${contexto(lote)}`}
                        onClick={() => fila.alterar(lote.loteId, lote.status === "em_preparacao" ? "finalizar" : "iniciar")}>
                        {fila.mutacao === lote.loteId ? "Conferindo…" : lote.status === "em_preparacao" ? "Marcar como pronto" : "Iniciar preparo"}
                        {lote.status === "em_preparacao" ? <Check aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
                      </Button>}
                    </footer>
                  </article>
                </li>)}
              </ol> : <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">{coluna.vazio}</p>}
            </section>;
          })}
        </div>
        <p className="mt-7 flex items-start gap-2 text-xs text-muted-foreground"><Info aria-hidden="true" className="size-4 shrink-0" />Aqui aparecem somente os lotes confirmados. Novas rodadas chegam separadamente.</p>
      </>}
    </div>}
  </section>;
}
