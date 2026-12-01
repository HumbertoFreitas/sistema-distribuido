import type { ReactNode } from "react";
import { Outlet } from "react-router";
import { LogOut } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { BrandMark } from "../components/BrandMark";
import { Avatar, AvatarFallback } from "../components/ui/avatar";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import type { Role } from "../types/auth";

const roleLabels: Record<Role, string> = { garcom: "Garçom", cozinha: "Cozinha", gerente: "Gerente" };

export function AppShell({ children, actions }: { children?: ReactNode; actions?: ReactNode }) {
  const { session, logout } = useAuth();
  const usuario = session?.usuario;
  const parts = usuario?.login.trim().split(/[\s._-]+/).filter(Boolean) ?? [];
  const initials = (parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}` : parts[0]?.slice(0, 2) ?? "").toLocaleUpperCase("pt-BR");
  return <div className="min-h-dvh bg-background">
    <a className="skip-link fixed top-2 left-2 z-50 -translate-y-24 rounded-lg bg-primary px-4 py-3 text-primary-foreground focus:translate-y-0" href="#conteudo">Ir ao conteúdo</a>
    <header className="topbar h-[66px] border-b bg-card sm:h-[78px]">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <BrandMark />
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          {actions}
          {usuario && <div className="flex min-w-0 items-center gap-2.5">
            <Avatar><AvatarFallback>{initials}</AvatarFallback></Avatar>
            <div className="hidden min-w-0 sm:block">
              <p className="max-w-44 truncate text-sm font-medium" title={usuario.login}>{usuario.login}</p>
              <Badge variant="secondary">{roleLabels[usuario.role]}</Badge>
            </div>
            <span className="sr-only sm:hidden">{usuario.login}, {roleLabels[usuario.role]}</span>
          </div>}
          <Button variant="ghost" onClick={logout}><LogOut aria-hidden="true" /><span>Sair</span></Button>
        </div>
      </div>
    </header>
    <main id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">{children !== undefined ? children : <Outlet />}</main>
  </div>;
}
