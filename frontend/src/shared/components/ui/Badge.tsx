import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

export type BadgeVariante =
  | "success"
  | "warning"
  | "info"
  | "destructive"
  | "accent"
  | "neutral";

export interface BadgeProps {
  variante?: BadgeVariante;
  tamanho?: "xs" | "sm";
  formato?: "pill" | "rounded";
  comBorda?: boolean;
  title?: string;
  className?: string;
  children: ReactNode;
}

const VARIANTES_BADGE: Record<BadgeVariante, { base: string; borda: string }> = {
  success: {
    base: "bg-success-subtle text-success",
    borda: "border border-success/30",
  },
  warning: {
    base: "bg-warning-subtle text-warning",
    borda: "border border-warning/30",
  },
  info: {
    base: "bg-info-subtle text-info",
    borda: "border border-info/30",
  },
  destructive: {
    base: "bg-destructive/10 text-destructive",
    borda: "border border-destructive/30",
  },
  accent: {
    base: "bg-primary/10 text-primary",
    borda: "border border-primary/25",
  },
  neutral: {
    base: "bg-muted text-muted-foreground",
    borda: "border border-border",
  },
};

/** Rótulo de status ou contagem com tokens semânticos calibrados para claro e escuro. */
export function Badge({
  variante = "neutral",
  tamanho = "sm",
  formato = "pill",
  comBorda = false,
  title,
  className,
  children,
}: BadgeProps) {
  const estilos = VARIANTES_BADGE[variante];

  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center gap-1 font-semibold whitespace-nowrap shrink-0",
        tamanho === "xs" ? "px-1.5 py-0.5 text-xs" : "px-2 py-0.5 text-xs",
        formato === "pill" ? "rounded-full" : "rounded",
        estilos.base,
        comBorda && estilos.borda,
        className
      )}
    >
      {children}
    </span>
  );
}
