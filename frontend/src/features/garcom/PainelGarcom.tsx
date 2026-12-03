import { useState } from "react";
import type { FormEvent } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Utensils,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/shared/components/ui/alert";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Separator } from "@/shared/components/ui/separator";
import { formatCentavos, formatHora, formatMesaNumero, formatShortId } from "@/shared/lib/format";
import type { StatusComanda, StatusLotePedido } from "@/shared/types/domain";
import type { ConectarAlertas, ServicoGarcom } from "./types";
import { useAtendimentoGarcom } from "./useAtendimentoGarcom";

const ROTULO_STATUS_COMANDA: Record<StatusComanda, string> = {
  criado: "Criada",
  aguardando_preparacao: "Aguardando cozinha",
  em_preparacao: "Em preparo",
  pronto: "Pronto para entrega",
  entregue: "Entregue",
  finalizado: "Finalizada",
};

const ROTULO_STATUS_LOTE: Record<StatusLotePedido, string> = {
  aguardando_preparacao: "Aguardando preparo",
  em_preparacao: "Em preparo",
  pronto: "Pronto para entrega",
  entregue: "Entregue",
  cancelado: "Cancelado",
};

function classeStatusLote(status: StatusLotePedido): string {
  if (status === "aguardando_preparacao") return "border-warning/30 bg-warning-subtle text-warning";
  if (status === "em_preparacao") return "border-info/30 bg-info-subtle text-info";
  if (status === "pronto") return "border-success/30 bg-success-subtle text-success";
  return "";
}

function varianteStatusLote(
  status: StatusLotePedido,
): "default" | "secondary" | "destructive" | "outline" {
  if (status === "cancelado") return "destructive";
  if (status === "entregue") return "secondary";
  return "outline";
}

export type PainelGarcomProps = {
  servico: ServicoGarcom;
  chaveSessao: string | null;
  usuarioId: string | null;
  conectarAlertas?: ConectarAlertas;
  aoTentarReconectarAlertas?: () => void;
};

export function PainelGarcom({
  servico,
  chaveSessao,
  usuarioId,
  conectarAlertas,
  aoTentarReconectarAlertas,
}: PainelGarcomProps) {
  const {
    estado,
    selecionarMesa,
    atualizarAgora,
    abrirComanda,
    adicionarItem,
    retirarItem,
    confirmarLote,
    entregarLote,
    encerrarComanda,
    dispensarAlerta,
    abrirPedidoAlerta,
  } = useAtendimentoGarcom(servico, chaveSessao, usuarioId, conectarAlertas);

  const [produtoSelecionadoId, setProdutoSelecionadoId] = useState("");
  const [quantidadeTexto, setQuantidadeTexto] = useState("1");

  const pedido = estado.pedidoSelecionado;
  const rascunhos =
    pedido?.itens.filter(item => item.loteId === null && !item.removido) ?? [];
  const lotes = pedido?.lotes ?? [];
  const comandaAberta = pedido !== null && pedido.finalizadoEm === null;
  const bloqueioEdicaoRascunho = estado.ocupado || estado.confirmacaoIncerta || !comandaAberta;

  const produtoAtivoId =
    estado.produtos.some(p => p.id === produtoSelecionadoId)
      ? produtoSelecionadoId
      : estado.produtos[0]?.id ?? "";

  const aoAdicionarItem = async (event: FormEvent) => {
    event.preventDefault();
    const quantidade = Number.parseInt(quantidadeTexto, 10);
    if (!produtoAtivoId || !Number.isInteger(quantidade) || quantidade < 1 || quantidade > 2_147_483_647) {
      return;
    }
    await adicionarItem(produtoAtivoId, quantidade);
    setQuantidadeTexto("1");
  };

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Atendimento</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Abra comandas, adicione itens por rodada, envie lotes à cozinha e registre entregas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {estado.atualizadoEm && (
            <span className="text-xs text-muted-foreground tabular-nums">
              Atualizado às {formatHora(estado.atualizadoEm)}
            </span>
          )}
          {estado.alertaStatus === "conectado" && (
            <Badge variant="secondary" className="gap-1.5">
              <Bell className="size-3.5" aria-hidden="true" />
              Alertas ativos
            </Badge>
          )}
          {estado.alertaStatus === "conectando" && (
            <Badge variant="outline">Conectando alertas...</Badge>
          )}
          {estado.alertaStatus === "indisponivel" && (
            <div className="flex items-center gap-2">
              <Badge variant="destructive">Alertas indisponíveis</Badge>
              {aoTentarReconectarAlertas && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={aoTentarReconectarAlertas}
                  disabled={estado.ocupado}
                >
                  Reconectar
                </Button>
              )}
            </div>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void atualizarAgora();
            }}
            disabled={estado.atualizando || estado.ocupado || estado.bloqueado}
          >
            <RefreshCw
              className={`size-4 ${estado.atualizando ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Atualizar
          </Button>
        </div>
      </div>

      {estado.desatualizado && (
        <Alert>
          <AlertTriangle className="size-4" aria-hidden="true" />
          <AlertTitle>Visão possivelmente desatualizada</AlertTitle>
          <AlertDescription>
            A última atualização falhou. Exibindo o último estado conhecido até nova consulta.
          </AlertDescription>
        </Alert>
      )}

      {estado.alertaStatus === "indisponivel" && estado.alertaMensagem && (
        <Alert>
          <Bell className="size-4" aria-hidden="true" />
          <AlertTitle>Alertas em tempo real indisponíveis</AlertTitle>
          <AlertDescription>{estado.alertaMensagem}</AlertDescription>
        </Alert>
      )}

      {estado.erro && (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" aria-hidden="true" />
          <AlertTitle>Atenção</AlertTitle>
          <AlertDescription>{estado.erro}</AlertDescription>
          {!estado.bloqueado && (
            <div className="mt-3">
              <Button
                variant="outline"
                size="sm"
                disabled={estado.atualizando || estado.ocupado}
                onClick={() => {
                  void atualizarAgora();
                }}
              >
                Tentar novamente
              </Button>
            </div>
          )}
        </Alert>
      )}

      {estado.aviso && !estado.erro && (
        <Alert>
          <CheckCircle2 className="size-4" aria-hidden="true" />
          <AlertTitle>Atualização</AlertTitle>
          <AlertDescription>{estado.aviso}</AlertDescription>
        </Alert>
      )}

      {estado.alertas.length > 0 && (
        <section aria-label="Alertas de pratos prontos" className="space-y-2">
          {estado.alertas.map(alerta => (
            <Alert key={alerta.eventId} className="border-primary/40 bg-accent">
              <Bell className="size-4 text-primary" aria-hidden="true" />
              <AlertTitle>
                {formatMesaNumero(alerta.mesaNumero)} · Lote {formatShortId(alerta.loteId)} pronto!
              </AlertTitle>
              <AlertDescription className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    void abrirPedidoAlerta(alerta.pedidoId);
                  }}
                >
                  Abrir comanda
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => dispensarAlerta(alerta.eventId)}
                >
                  Dispensar
                </Button>
              </AlertDescription>
            </Alert>
          ))}
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <section aria-labelledby="titulo-mesas" className="space-y-3 min-w-0">
          <h2 id="titulo-mesas" className="text-lg font-semibold">
            Mesas
          </h2>
          {estado.mesas === null ? (
            <div role="status" className="space-y-3">
              <p className="text-sm text-muted-foreground">Carregando mesas…</p>
              {[0, 1, 2].map(i => (
                <div
                  key={i}
                  className="h-20 animate-pulse rounded-xl border bg-muted"
                  aria-hidden="true"
                />
              ))}
            </div>
          ) : estado.mesas.length === 0 ? (
            <p className="rounded-xl border bg-card px-5 py-6 text-sm text-muted-foreground">
              Nenhuma mesa ativa cadastrada.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
              {estado.mesas.map(mesa => {
                const selecionada = estado.mesaSelecionadaId === mesa.id;
                const ocupadaOutroGarcom = mesa.ocupada && mesa.pedidoId === null;
                return (
                  <div
                    key={mesa.id}
                    className={`rounded-xl border p-4 transition-colors ${
                      selecionada ? "border-primary bg-accent" : "bg-card"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{formatMesaNumero(mesa.numero)}</span>
                      {!mesa.ocupada ? (
                        <Badge variant="secondary">Livre</Badge>
                      ) : ocupadaOutroGarcom ? (
                        <Badge variant="outline">Outro garçom</Badge>
                      ) : (
                        <Badge variant="default">Sua comanda</Badge>
                      )}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {!mesa.ocupada ? (
                        <Button
                          size="sm"
                          className="w-full sm:w-auto"
                          disabled={estado.ocupado || estado.bloqueado}
                          onClick={() => {
                            void abrirComanda(mesa.id);
                          }}
                        >
                          Abrir comanda
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant={selecionada ? "default" : "outline"}
                          className="w-full sm:w-auto"
                          disabled={ocupadaOutroGarcom || estado.ocupado || estado.bloqueado}
                          onClick={() => {
                            void selecionarMesa(mesa.id);
                          }}
                        >
                          {ocupadaOutroGarcom ? "Indisponível" : "Ver comanda"}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section aria-labelledby="titulo-comanda" className="min-w-0 rounded-xl border bg-card p-4 sm:p-6">
          {!pedido ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground">
              <Utensils className="mb-3 size-8 opacity-60" aria-hidden="true" />
              <h2 id="titulo-comanda" className="text-base font-medium text-foreground">
                Nenhuma comanda selecionada
              </h2>
              <p className="mt-1 max-w-sm text-sm">
                Selecione uma mesa com comanda sua ou abra uma nova comanda em uma mesa livre.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 id="titulo-comanda" className="text-xl font-semibold">
                      {formatMesaNumero(pedido.mesaNumero)}
                    </h2>
                    <Badge variant={pedido.status === "pronto" ? "default" : "secondary"}>
                      {ROTULO_STATUS_COMANDA[pedido.status]}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Comanda {formatShortId(pedido.id)} · Aberta às {formatHora(pedido.criadoEm)}
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-xs text-muted-foreground">Total da comanda</p>
                  <p className="text-2xl font-semibold tabular-nums">
                    {formatCentavos(pedido.totalCentavos)}
                  </p>
                </div>
              </div>

              {comandaAberta && (
                <>
                  <Separator />
                  <form onSubmit={aoAdicionarItem} className="space-y-3">
                    <h3 className="text-sm font-semibold">Adicionar item ao rascunho</h3>
                    {estado.confirmacaoIncerta && (
                      <p className="text-xs text-destructive">
                        Confirmação pendente em andamento. Reenvie ou aguarde a conciliação do lote antes de editar rascunhos.
                      </p>
                    )}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_110px_auto] sm:items-end">
                      <div className="space-y-1.5">
                        <Label htmlFor="garcom-produto">Produto disponível</Label>
                        <select
                          id="garcom-produto"
                          className="ui-touch-target flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-base sm:text-sm"
                          value={produtoAtivoId}
                          onChange={event => setProdutoSelecionadoId(event.target.value)}
                          disabled={bloqueioEdicaoRascunho || estado.produtos.length === 0}
                        >
                          {estado.produtos.length === 0 ? (
                            <option value="">Nenhum produto disponível</option>
                          ) : (
                            estado.produtos.map(produto => (
                              <option key={produto.id} value={produto.id}>
                                {produto.nome} — {formatCentavos(produto.precoCentavos)}
                              </option>
                            ))
                          )}
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="garcom-quantidade">Quantidade</Label>
                        <Input
                          id="garcom-quantidade"
                          type="number"
                          min={1}
                          max={2147483647}
                          step={1}
                          value={quantidadeTexto}
                          onChange={event => setQuantidadeTexto(event.target.value)}
                          disabled={bloqueioEdicaoRascunho}
                        />
                      </div>
                      <Button
                        type="submit"
                        disabled={bloqueioEdicaoRascunho || !produtoAtivoId}
                        className="w-full sm:w-auto"
                      >
                        <Plus className="size-4" aria-hidden="true" />
                        Adicionar
                      </Button>
                    </div>
                  </form>
                </>
              )}

              <Separator />

              <div className="space-y-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <h3 className="text-sm font-semibold">
                    Rascunho atual ({rascunhos.length})
                  </h3>
                  {comandaAberta && (rascunhos.length > 0 || estado.lotePendenteId !== null) && (
                    <Button
                      size="sm"
                      disabled={estado.ocupado}
                      onClick={() => {
                        void confirmarLote();
                      }}
                    >
                      <Send className="size-4" aria-hidden="true" />
                      {estado.lotePendenteId
                        ? "Tentar reenvio do lote"
                        : "Enviar lote para cozinha"}
                    </Button>
                  )}
                </div>

                {rascunhos.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Nenhum item em rascunho nesta rodada.
                  </p>
                ) : (
                  <ul className="divide-y rounded-lg border">
                    {rascunhos.map(item => (
                      <li
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium break-words [overflow-wrap:anywhere]">
                            {item.quantidade}x {item.nomeProduto}
                          </p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {formatCentavos(item.precoUnitarioCentavos)} un. · Subtotal{" "}
                            {formatCentavos(item.precoUnitarioCentavos * item.quantidade)}
                          </p>
                        </div>
                        {comandaAberta && (
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={bloqueioEdicaoRascunho}
                            onClick={() => {
                              void retirarItem(item.id);
                            }}
                            aria-label={`Remover ${item.nomeProduto}`}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                            Remover
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <Separator />

              <div className="space-y-3">
                <h3 className="text-sm font-semibold">Lotes enviados ({lotes.length})</h3>
                {lotes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhum lote enviado à cozinha ainda.</p>
                ) : (
                  <div className="space-y-3">
                    {lotes.map(lote => {
                      const itensLote = pedido.itens.filter(item => item.loteId === lote.id);
                      const podeRetirarConfirmado =
                        comandaAberta &&
                        lote.status === "aguardando_preparacao" &&
                        !estado.ocupado;
                      return (
                        <div key={lote.id} className="rounded-lg border p-3 sm:p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold">
                                Lote {formatShortId(lote.id)}
                              </span>
                              <Badge
                                variant={varianteStatusLote(lote.status)}
                                className={classeStatusLote(lote.status)}
                              >
                                {ROTULO_STATUS_LOTE[lote.status]}
                              </Badge>
                              {lote.envioPendente && (
                                <Badge variant="destructive">Envio pendente</Badge>
                              )}
                            </div>

                            {comandaAberta && lote.status === "pronto" && (
                              <Button
                                size="sm"
                                disabled={estado.ocupado}
                                onClick={() => {
                                  void entregarLote(lote.id);
                                }}
                              >
                                <CheckCircle2 className="size-4" aria-hidden="true" />
                                Registrar entrega
                              </Button>
                            )}
                          </div>

                          <ul className="space-y-1.5 text-sm">
                            {itensLote.map(item => (
                              <li
                                key={item.id}
                                className="flex flex-wrap items-center justify-between gap-2"
                              >
                                <span
                                  className={`min-w-0 break-words [overflow-wrap:anywhere] tabular-nums ${
                                    item.removido ? "line-through text-muted-foreground" : ""
                                  }`}
                                >
                                  {item.quantidade}x {item.nomeProduto} (
                                  {formatCentavos(item.precoUnitarioCentavos * item.quantidade)})
                                  {item.removido ? " · retirado" : ""}
                                </span>
                                {!item.removido && podeRetirarConfirmado && (
                                  <Button
                                    size="xs"
                                    variant="destructive"
                                    disabled={estado.ocupado}
                                    onClick={() => {
                                      void retirarItem(item.id);
                                    }}
                                  >
                                    Retirar
                                  </Button>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {comandaAberta && (
                <>
                  <Separator />
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-muted-foreground">
                      Encerramento liberado apenas sem rascunhos, sem envio pendente e com todos os lotes ativos entregues.
                    </p>
                    <Button
                      variant="outline"
                      disabled={estado.ocupado || estado.confirmacaoIncerta}
                      onClick={() => {
                        void encerrarComanda();
                      }}
                    >
                      Encerrar comanda
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
