import { useCallback, useEffect, useState } from "react";
import { criarServicoGarcom, PainelGarcom } from "@/features/garcom";
import type { ConectarAlertas } from "@/features/garcom";
import { useAuth } from "@/shared/contexts/AuthContext";
import { AppShell } from "@/shared/layouts/AppShell";
import { api } from "@/shared/services/api";
import { getPublicConfig, retryPublicConfig } from "@/shared/services/config";
import { readAuthSnapshot } from "@/shared/services/sessionStore";
import { iniciarAlertas } from "@/shared/services/socket";
import { isApiError } from "@/shared/types/api";

const servico = criarServicoGarcom(api);

export function GarcomPage() {
  const { session, loading, error } = useAuth();
  const [tentativaConfig, setTentativaConfig] = useState(0);
  const snapshot = readAuthSnapshot();
  const valida =
    !loading &&
    !error &&
    session?.usuario.role === "garcom" &&
    snapshot !== null &&
    snapshot.token === session.token;

  const usuarioId = valida ? session.usuario.id : null;
  const token = valida ? snapshot.token : null;
  const chaveSessao = valida
    ? `garcom:${session.usuario.id}:${snapshot.generation}:${tentativaConfig}`
    : null;

  useEffect(() => {
    document.title = "Atendimento · Sabor & Arte";
  }, []);

  const conectarAlertas = useCallback<ConectarAlertas>(
    (onPronto, onReconectar, onIndisponivel) => {
      if (!token) {
        return () => {};
      }
      let encerrado = false;
      let encerrarSocket: (() => void) | undefined;

      const carregar = tentativaConfig > 0 ? retryPublicConfig : getPublicConfig;
      carregar()
        .then(config => {
          if (encerrado) return;
          encerrarSocket = iniciarAlertas(config.socketUrl, token, onPronto, onReconectar);
        })
        .catch(cause => {
          if (encerrado) return;
          const mensagem = isApiError(cause)
            ? cause.message
            : "Alertas indisponíveis no momento. As consultas REST seguem funcionando.";
          onIndisponivel?.(mensagem);
        });

      return () => {
        encerrado = true;
        encerrarSocket?.();
      };
    },
    [token, tentativaConfig],
  );

  return (
    <AppShell>
      <PainelGarcom
        servico={servico}
        chaveSessao={chaveSessao}
        usuarioId={usuarioId}
        conectarAlertas={token ? conectarAlertas : undefined}
        aoTentarReconectarAlertas={() => setTentativaConfig(n => n + 1)}
      />
    </AppShell>
  );
}
