import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { AppShell } from "@/shared/layouts/AppShell";
import { Button } from "@/shared/components/ui/button";
import { Alert } from "@/shared/components/ui/alert";
import type { Mesa, Pedido, Produto } from "@/shared/types/domain";
import { isApiError } from "@/shared/types/api";
import { formatHora } from "@/shared/lib/format";
import { listMesas, listPedidos, listProdutos } from "../services/gerenteApi";
import { ComandasTab } from "../components/ComandasTab";
import { CardapioTab } from "../components/CardapioTab";
import { MesasTab } from "../components/MesasTab";
import { StatusToast } from "../components/StatusToast";

type Resource<T> = { data: T[]; loaded: boolean; error: string | null };
const empty = <T,>(): Resource<T> => ({ data: [], loaded: false, error: null });
function resultState<T>(previous: Resource<T>, result: PromiseSettledResult<T[]>): Resource<T> {
  if (result.status === "fulfilled") return { data: result.value, loaded: true, error: null };
  const cause: unknown = result.reason;
  return { ...previous, error: isApiError(cause) || cause instanceof Error ? cause.message : "Não foi possível carregar as informações." };
}
const tabs = ["Comandas", "Cardápio", "Mesas"] as const;
export function GerentePage() {
  const mutationLocks = useRef(0);
  const [mutating, setMutating] = useState(false);
  const onMutationStateChange = useCallback((pending: boolean) => {
    mutationLocks.current = Math.max(0, mutationLocks.current + (pending ? 1 : -1));
    setMutating(mutationLocks.current > 0);
  }, []);
  const [tab, setTab] = useState(0);
  const [pedidos, setPedidos] = useState<Resource<Pedido>>(empty);
  const [produtos, setProdutos] = useState<Resource<Produto>>(empty);
  const [mesas, setMesas] = useState<Resource<Mesa>>(empty);
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; id: number } | null>(null);
  const controller = useRef<AbortController | null>(null);
  const requestId = useRef(0);
  const toastId = useRef(0);
  const mounted = useRef(false);
  const notify = useCallback((message: string) => setToast({ message, id: ++toastId.current }), []);
  const reload = useCallback(async (manual = false) => {
    controller.current?.abort();
    const abort = new AbortController(); controller.current = abort;
    const id = ++requestId.current;
    setLoading(true);
    const results = await Promise.allSettled([listPedidos(abort.signal), listProdutos(abort.signal), listMesas(abort.signal)]);
    if (!mounted.current || abort.signal.aborted || id !== requestId.current) return;
    setPedidos(previous => resultState(previous, results[0]));
    setProdutos(previous => resultState(previous, results[1]));
    setMesas(previous => resultState(previous, results[2]));
    setLoading(false);
    if (results.every(result => result.status === "fulfilled")) {
      setUpdatedAt(new Date().toISOString());
      if (manual) notify("Informações atualizadas.");
    } else if (manual) notify("Algumas informações não puderam ser atualizadas.");
  }, [notify]);
  const cancelReads = useCallback(() => { requestId.current++; controller.current?.abort(); }, []);
  useEffect(() => {
    document.title = "Gerência · Sabor & Arte";
    mounted.current = true;
    let active = true;
    queueMicrotask(() => { if (active) void reload(); });
    return () => { active = false; mounted.current = false; cancelReads(); };
  }, [reload, cancelReads]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5500);
    return () => window.clearTimeout(timer);
  }, [toast]);
  const onChanged = useCallback(async (message: string) => {
    if (!mounted.current) return;
    notify(message);
    await reload();
  }, [notify, reload]);
  const current = [pedidos, produtos, mesas][tab];
  return <AppShell><div className="min-w-0 space-y-6">
    <header className="flex items-center justify-between gap-3"><div><h1 className="text-2xl font-semibold sm:text-3xl">Gerência</h1><p className="mt-1 text-sm text-muted-foreground">O essencial para cuidar da operação.</p></div><div className="flex shrink-0 items-center gap-3"><span className="hidden text-xs text-muted-foreground md:inline">{updatedAt ? `Atualizado às ${formatHora(updatedAt)}` : "Aguardando atualização"}</span><Button variant="outline" disabled={loading || mutating} onClick={() => void reload(true)}><RefreshCw aria-hidden="true" className={loading ? "animate-spin" : ""} />Atualizar</Button></div></header>
    <div role="tablist" aria-label="Áreas da gerência" className="flex gap-1 border-b">{tabs.map((label, index) => <button key={label} id={`gerente-tab-${index}`} role="tab" type="button" disabled={mutating} aria-selected={tab === index} aria-controls={`gerente-panel-${index}`} tabIndex={tab === index ? 0 : -1} className={`min-w-0 border-b-2 px-3 py-3 text-sm font-medium sm:px-5 ${tab === index ? "border-primary text-primary" : "border-transparent text-muted-foreground"}`} onClick={() => { if (!mutationLocks.current) setTab(index); }} onKeyDown={event => {
      if (mutationLocks.current) { event.preventDefault(); return; }
      const next = event.key === "ArrowRight" ? (index + 1) % 3 : event.key === "ArrowLeft" ? (index + 2) % 3 : event.key === "Home" ? 0 : event.key === "End" ? 2 : null;
      if (next !== null) { event.preventDefault(); setTab(next); document.getElementById(`gerente-tab-${next}`)?.focus(); }
    }}>{label}</button>)}</div>
    <div role="tabpanel" id={`gerente-panel-${tab}`} aria-labelledby={`gerente-tab-${tab}`} className="min-w-0 space-y-4">
      {current.error && <Alert variant="destructive"><p>{current.loaded ? "Não foi possível atualizar. Você está vendo a última consulta. Tente novamente antes de continuar." : current.error}</p><div className="mt-2"><Button variant="outline" disabled={loading || mutating} onClick={() => void reload()}>Tentar novamente</Button></div></Alert>}
      {!current.loaded && loading ? <div role="status" className="space-y-3"><p className="text-sm text-muted-foreground">Carregando informações…</p>{[0, 1, 2].map(index => <div key={index} className="h-16 animate-pulse rounded-lg bg-muted" aria-hidden="true" />)}</div> : current.loaded && <>
        {tab === 0 && <ComandasTab pedidos={pedidos.data} onChanged={onChanged} onRefresh={reload} onMutationStateChange={onMutationStateChange} />}
        {tab === 1 && <CardapioTab produtos={produtos.data} onChanged={onChanged} onRefresh={reload} onMutationStateChange={onMutationStateChange} />}
        {tab === 2 && <MesasTab mesas={mesas.data} pedidos={pedidos.data} onChanged={onChanged} onRefresh={reload} onMutationStateChange={onMutationStateChange} />}
      </>}
    </div>
  </div>{toast && <StatusToast message={toast.message} onClose={() => setToast(null)} />}</AppShell>;
}
