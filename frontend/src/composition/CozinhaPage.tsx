import { useEffect } from "react";
import { criarServicoCozinha, PainelCozinha } from "@/features/cozinha";
import { useAuth } from "@/shared/contexts/AuthContext";
import { AppShell } from "@/shared/layouts/AppShell";
import { api } from "@/shared/services/api";
import { readAuthSnapshot } from "@/shared/services/sessionStore";

const servico = criarServicoCozinha(api);

export function CozinhaPage() {
  const { session, loading, error } = useAuth();
  const snapshot = readAuthSnapshot();
  // A geração muda até no relogin com token idêntico; nunca entregar a credencial à feature.
  const chaveSessao = !loading && !error && session?.usuario.role === "cozinha" &&
    snapshot?.token === session.token ? `cozinha:${snapshot.generation}` : null;

  useEffect(() => { document.title = "Cozinha · Sabor & Arte"; }, []);

  return <AppShell><PainelCozinha servico={servico} chaveSessao={chaveSessao} /></AppShell>;
}
