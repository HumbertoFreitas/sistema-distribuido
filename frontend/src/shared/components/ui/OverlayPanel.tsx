import type { ReactNode } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { IconActionButton } from "./IconActionButton";
import { cn } from "@/shared/lib/utils";

export interface OverlayPanelProps {
  isOpen: boolean;
  onClose: () => void;
  titulo: string;
  subtitulo?: string;
  children: ReactNode;
  fecharBloqueado?: boolean;
  tamanho?: "sm" | "md" | "lg";
  className?: string;
  initialFocus?: Dialog.Popup.Props["initialFocus"];
  focoRetorno?: () => HTMLElement | null;
}

const larguras = { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl" };

// A biblioteca mantém foco, isolamento modal e fechamento no mesmo contrato.
export function OverlayPanel({ isOpen, onClose, titulo, subtitulo, children, fecharBloqueado = false,
  tamanho = "md", className, initialFocus, focoRetorno, lateral = false }: OverlayPanelProps & { lateral?: boolean }) {
  return <Dialog.Root open={isOpen} disablePointerDismissal={fecharBloqueado}
    onOpenChange={(open, details) => {
      if (open) return;
      if (fecharBloqueado) details.cancel();
      else onClose();
    }}>
    <Dialog.Portal>
      <Dialog.Backdrop className="fixed inset-0 z-40 bg-overlay" />
      <Dialog.Popup initialFocus={initialFocus}
        finalFocus={focoRetorno ? () => focoRetorno() ?? true : true}
        className={cn("fixed z-50 flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden bg-card text-card-foreground shadow-xl",
          lateral ? "inset-y-0 right-0 h-dvh max-h-dvh w-full rounded-none" : "top-1/2 left-1/2 w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 rounded-xl",
          larguras[tamanho], className)}>
        <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div className="min-w-0 space-y-1">
            <Dialog.Title className="text-lg font-semibold wrap-anywhere">{titulo}</Dialog.Title>
            {(subtitulo || fecharBloqueado) && <Dialog.Description className="text-sm text-muted-foreground">
              {fecharBloqueado ? "Aguarde a conclusão da ação para fechar." : subtitulo}
            </Dialog.Description>}
          </div>
          <Dialog.Close render={<IconActionButton label="Fechar" disabled={fecharBloqueado} />}>
            <X aria-hidden="true" className="size-4" />
          </Dialog.Close>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-5">{children}</div>
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>;
}
