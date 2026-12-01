import { useEffect } from "react";
import { Link } from "react-router";
import { BrandMark } from "@/shared/components/BrandMark";
import { Button } from "@/shared/components/ui/button";

export function NotFoundPage() {
  useEffect(() => { document.title = "Página não encontrada · Sabor & Arte"; }, []);
  return <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center"><BrandMark /><p className="text-sm text-muted-foreground">404</p><h1 className="text-3xl font-semibold">Página não encontrada</h1><p>Este endereço não está disponível. Vamos voltar ao início?</p><Button nativeButton={false} role="link" render={<Link to="/" />}>Voltar ao início</Button></main>;
}
