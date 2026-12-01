import type { ReactNode } from "react";
import { Link, Navigate, Outlet } from "react-router";
import type { Role } from "../types/auth";
import { useAuth } from "../contexts/AuthContext";
import { BrandMark } from "../components/BrandMark";
import { Button } from "../components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "../components/ui/alert";

export type ProtectedRouteProps = {
  allowedRoles?: readonly Role[];
  roles?: readonly Role[];
  children?: ReactNode;
};

function SessionScreen({ children }: { children: ReactNode }) {
  return <main className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-background px-6 py-12">
    <BrandMark />
    <div className="w-full max-w-md rounded-xl border bg-card p-6 shadow-sm">{children}</div>
  </main>;
}

export function ProtectedRoute({ allowedRoles, roles, children }: ProtectedRouteProps) {
  const { session, loading, error, retrySession, logout } = useAuth();
  if (loading) return <SessionScreen><p role="status" className="text-center text-muted-foreground">Verificando sua sessão…</p></SessionScreen>;
  if (error) return <SessionScreen>
    <Alert><AlertTitle>Não foi possível verificar sua sessão</AlertTitle>
      <AlertDescription>Seus dados de acesso foram preservados. Confira a conexão e tente novamente.</AlertDescription></Alert>
    <div className="mt-6 flex flex-wrap gap-3">
      <Button onClick={() => { void retrySession(); }}>Tentar novamente</Button>
      <Button variant="outline" onClick={logout}>Voltar ao login</Button>
    </div>
  </SessionScreen>;
  if (!session) return <Navigate to="/login" replace />;
  const allowed = allowedRoles ?? roles;
  if (allowed && !allowed.includes(session.usuario.role)) return <SessionScreen>
    <h1 className="text-xl font-semibold">Acesso negado</h1>
    <p className="mt-3 text-muted-foreground">Seu perfil atual não tem permissão para esta área.</p>
    <div className="mt-6 flex flex-wrap gap-3">
      <Button nativeButton={false} role="link" render={<Link to={`/${session.usuario.role}`} />}>Ir para meu painel</Button>
      <Button variant="outline" onClick={logout}>Sair</Button>
    </div>
  </SessionScreen>;
  return children !== undefined ? children : <Outlet />;
}
