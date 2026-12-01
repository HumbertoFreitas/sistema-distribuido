import * as React from "react";
import { cn } from "@/shared/lib/utils";

export type VarianteAlertBanner = "info" | "success" | "warning" | "destructive";

export interface AlertBannerProps extends React.HTMLAttributes<HTMLDivElement> {
  variante?: VarianteAlertBanner;
  icone?: React.ReactNode;
  titulo?: React.ReactNode;
}

const VARIANTE_CLASSES: Record<VarianteAlertBanner, string> = {
  info: "border-info/30 bg-info-subtle text-info",
  success: "border-success/30 bg-success-subtle text-success",
  warning: "border-warning/30 bg-warning-subtle text-warning",
  destructive: "border-destructive/30 bg-destructive/10 text-destructive",
};

export function AlertBanner({
  variante = "info",
  icone,
  titulo,
  role,
  className,
  children,
  ...props
}: AlertBannerProps) {
  const roleResolvido =
    role ?? (variante === "destructive" ? "alert" : "status");

  return (
    <div
      role={roleResolvido}
      className={cn(
        "rounded-lg border px-3.5 py-3 text-sm leading-relaxed flex items-start gap-2.5",
        VARIANTE_CLASSES[variante],
        className,
      )}
      {...props}
    >
      {icone && (
        <span className="shrink-0 mt-0.5" aria-hidden="true">
          {icone}
        </span>
      )}
      <div className="min-w-0 flex-1 space-y-0.5">
        {titulo && <p className="font-semibold text-sm leading-snug">{titulo}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}
