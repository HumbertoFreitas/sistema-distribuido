import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { IconActionButton } from "./ui/IconActionButton";

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  onBack?: () => void;
  children?: ReactNode;
}

export function PageHeader({ title, subtitle, badge, onBack, children }: PageHeaderProps) {
  return <header className="flex flex-wrap items-center justify-between gap-4">
    <div className="flex min-w-0 items-center gap-3">
      {onBack && <IconActionButton label="Voltar" onClick={onBack}><ArrowLeft aria-hidden="true" /></IconActionButton>}
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-semibold wrap-anywhere">{title}</h1>{badge}</div>
        {subtitle && <p className="text-sm text-muted-foreground wrap-anywhere">{subtitle}</p>}
      </div>
    </div>
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </header>;
}
