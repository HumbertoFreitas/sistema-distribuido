import { useEffect } from "react";
import { AppShell } from "@/shared/layouts/AppShell";
import type { Role } from "@/shared/types/auth";

const areas: Record<Role, string> = { garcom: "Atendimento", cozinha: "Cozinha", gerente: "Gerência" };

export function RolePlaceholder({ role }: { role: Role }) {
  const area = areas[role];
  useEffect(() => { document.title = `${area} · Sabor & Arte`; }, [area]);
  return <AppShell><h1 className="text-3xl font-semibold tracking-tight">{area}</h1><p className="mt-3 text-muted-foreground">Área autenticada pronta para integração do módulo de {area.toLocaleLowerCase("pt-BR")}.</p></AppShell>;
}
