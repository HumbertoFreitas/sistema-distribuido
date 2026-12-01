import { useCallback, useEffect, useRef, useState } from "react";
import type { AcaoPreparo, ServicoCozinha, SnapshotCozinha } from "./types";

type EstadoFila = {
  chave: string | null;
  lotes: SnapshotCozinha[] | null;
  atualizando: boolean;
  desatualizado: boolean;
  bloqueado: boolean;
  erro: string | null;
  aviso: string;
  mutacao: string | null;
  atualizadoEm: string | null;
  foco: { loteId: string } | null;
};
const inicial = (chave: string | null): EstadoFila => ({
  chave, lotes: null, atualizando: !!chave, desatualizado: false, bloqueado: false,
  erro: null, aviso: "", mutacao: null, atualizadoEm: null, foco: null,
});
const statusErro = (erro: unknown) => erro && typeof erro === "object" && "status" in erro ? erro.status : null;
const cancelado = (erro: unknown) => erro instanceof DOMException && erro.name === "AbortError" ||
  !!erro && typeof erro === "object" && "code" in erro && erro.code === "CANCELED";
type Comandos = {
  chave: string;
  ler(): Promise<void>;
  alterar(loteId: string, acao: AcaoPreparo): Promise<void>;
};

export function useFilaCozinha(servico: ServicoCozinha, chaveSessao: string | null) {
  const [estado, setEstado] = useState(() => inicial(chaveSessao));
  const comandos = useRef<Comandos | null>(null);

  useEffect(() => {
    let atual = inicial(chaveSessao);
    if (!chaveSessao) return;
    let encerrado = false;
    let lendo = false;
    let mutando = false;
    let leitura = 0;
    let controller: AbortController | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const publicar = (mudancas: Partial<EstadoFila>) => {
      if (encerrado) return;
      atual = { ...atual, ...mudancas };
      setEstado(atual);
    };
    const interromperLeitura = () => {
      clearTimeout(timer);
      leitura++;
      controller?.abort();
      controller = null;
      lendo = false;
    };
    const tratarAcesso = (erro: unknown) => {
      const status = statusErro(erro);
      if (status !== 401 && status !== 403) return false;
      interromperLeitura();
      publicar({ ...inicial(chaveSessao), atualizando: false, bloqueado: true,
        erro: status === 401 ? "Sua sessão expirou. Entre novamente para continuar." : "Seu perfil não tem acesso à cozinha." });
      return true;
    };
    const agendar = () => {
      clearTimeout(timer);
      if (!encerrado && !atual.bloqueado && document.visibilityState === "visible") {
        timer = setTimeout(() => { void ler(); }, 3000);
      }
    };
    async function ler() {
      if (encerrado || atual.bloqueado || lendo || mutando || document.visibilityState !== "visible") return;
      clearTimeout(timer);
      lendo = true;
      const numero = ++leitura;
      const pedido = new AbortController();
      controller = pedido;
      publicar({ atualizando: true });
      try {
        const lotes = await servico.listar(pedido.signal);
        if (encerrado || numero !== leitura) return;
        publicar({ lotes, desatualizado: false, erro: null, atualizadoEm: new Date().toISOString() });
      } catch (erro) {
        if (encerrado || numero !== leitura || cancelado(erro)) return;
        if (!tratarAcesso(erro)) publicar({ desatualizado: atual.lotes !== null,
          erro: "Não foi possível atualizar a fila. Tente novamente antes de continuar." });
      } finally {
        if (!encerrado && numero === leitura) {
          lendo = false;
          controller = null;
          publicar({ atualizando: false });
          agendar();
        }
      }
    }
    async function alterar(loteId: string, acao: AcaoPreparo) {
      if (encerrado || atual.bloqueado || mutando || atual.desatualizado) return;
      const lote = atual.lotes?.find(lote => lote.loteId === loteId);
      if (!lote || lote.status !== (acao === "iniciar" ? "aguardando_preparacao" : "em_preparacao")) return;
      mutando = true;
      interromperLeitura();
      publicar({ mutacao: loteId, atualizando: false, aviso: "" });
      try {
        // Uma mutação enviada não é cancelada nem repetida automaticamente.
        const resposta = await servico.alterar(loteId, acao);
        if (encerrado) return;
        publicar({ lotes: atual.lotes?.map(item => item.loteId === loteId ? resposta : item) ?? null,
          aviso: acao === "iniciar" ? "Preparo iniciado. Confira a fila atualizada." : "Preparo concluído. Confira a fila atualizada." });
      } catch (erro) {
        if (encerrado || tratarAcesso(erro)) return;
        publicar({ desatualizado: true,
          aviso: statusErro(erro) === 409 ? "O lote mudou. Confira a situação consultada antes de tentar novamente."
            : "Não foi possível confirmar a alteração. Ela pode ter sido registrada. Confira a fila antes de repetir." });
      } finally {
        mutando = false;
        if (!encerrado && !atual.bloqueado) {
          publicar({ mutacao: null });
          await ler();
          publicar({ foco: { loteId } });
        }
      }
    }
    const escopo: Comandos = { chave: chaveSessao, ler, alterar };
    comandos.current = escopo;
    const visibilidade = () => {
      interromperLeitura();
      publicar({ atualizando: false });
      if (document.visibilityState === "visible") void ler();
    };
    document.addEventListener("visibilitychange", visibilidade);
    void ler();
    return () => {
      encerrado = true;
      interromperLeitura();
      document.removeEventListener("visibilitychange", visibilidade);
      if (comandos.current === escopo) comandos.current = null;
    };
  }, [servico, chaveSessao]);

  const atualizar = useCallback(() => {
    if (comandos.current?.chave === chaveSessao) void comandos.current.ler();
  }, [chaveSessao]);
  const alterar = useCallback((loteId: string, acao: AcaoPreparo) => {
    if (comandos.current?.chave === chaveSessao) void comandos.current.alterar(loteId, acao);
  }, [chaveSessao]);
  // A troca de sessão já esconde a visão anterior no render, antes do cleanup.
  return { ...(estado.chave === chaveSessao ? estado : inicial(chaveSessao)), atualizar, alterar };
}
