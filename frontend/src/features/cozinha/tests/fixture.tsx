import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import axios from "axios";
import "@/shared/styles/index.css";
import { PainelCozinha, criarServicoCozinha } from "../index";
import type { RequisitarCozinha } from "../types";

declare global {
  interface Window { __cozinhaQA?: { sessao(chave: string | null): void } }
}

const ignorarAbort = new URLSearchParams(location.search).has("ignorarAbort");
const requisitar: RequisitarCozinha = async <T,>(path: string, options?: { method?: "GET" | "POST"; signal?: AbortSignal }) => {
  try {
    const resposta = await axios.request<T>({ url: path, method: options?.method,
      signal: ignorarAbort ? undefined : options?.signal, timeout: 10000 });
    return resposta.data;
  } catch (erro) {
    if (!axios.isAxiosError(erro)) throw erro;
    throw { status: erro.response?.status ?? null,
      code: erro.code === "ERR_CANCELED" ? "CANCELED" : erro.response?.data?.error?.code ?? erro.code,
      message: erro.response?.data?.error?.message ?? "Falha de teste." };
  }
};
const servico = criarServicoCozinha(requisitar);

export function Fixture() {
  const [chave, setChave] = useState<string | null>("sessao-A");
  useEffect(() => {
    window.__cozinhaQA = { sessao: setChave };
    return () => { delete window.__cozinhaQA; };
  }, []);
  return <>
    <aside className="border-b bg-muted px-4 py-2 text-xs text-muted-foreground">QA isolado da Cozinha · APIs simuladas apenas nos testes · não é uma rota da aplicação</aside>
    <main><PainelCozinha servico={servico} chaveSessao={chave} /></main>
  </>;
}
createRoot(document.getElementById("root")!).render(<StrictMode><Fixture /></StrictMode>);
