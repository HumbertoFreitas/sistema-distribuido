import { useState, type ReactElement, type ReactNode } from "react";
import { Popover } from "@base-ui/react/popover";

export interface PopoverAcoesProps {
  gatilho: ReactElement;
  rotulo: string;
  children: ReactNode | ((fechar: () => void) => ReactNode);
}

export function PopoverAcoes({ gatilho, rotulo, children }: PopoverAcoesProps) {
  const [aberto, setAberto] = useState(false);
  return <Popover.Root open={aberto} onOpenChange={setAberto}>
    <Popover.Trigger render={gatilho} />
    <Popover.Portal>
      <Popover.Positioner sideOffset={6} align="end" className="z-60">
        <Popover.Popup aria-label={rotulo} className="max-h-(--available-height) w-56 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg bg-popover p-2 text-popover-foreground shadow-lg">
          {typeof children === "function" ? children(() => setAberto(false)) : children}
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  </Popover.Root>;
}
