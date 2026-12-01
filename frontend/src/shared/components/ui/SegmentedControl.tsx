import { cn } from "@/shared/lib/utils";

export interface OpcaoSegmentedControl<T extends string> {
  valor: T;
  rotulo: string;
}

export interface SegmentedControlProps<T extends string> {
  opcoes: ReadonlyArray<OpcaoSegmentedControl<T>>;
  valor: T;
  onChange: (valor: T) => void;
  ariaLabel: string;
  tamanho?: "xs" | "sm";
  larguraTotal?: boolean;
  className?: string;
}

/** Alternador segmentado compacto em grupo de opções mutuamente exclusivas. */
export function SegmentedControl<T extends string>({
  opcoes,
  valor,
  onChange,
  ariaLabel,
  tamanho = "xs",
  larguraTotal = false,
  className,
}: SegmentedControlProps<T>) {
  const isXs = tamanho === "xs";

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "items-center p-0.5 rounded-md bg-muted border border-border",
        larguraTotal ? "grid w-full" : "inline-flex gap-0.5 shrink-0",
        className
      )}
      style={
        larguraTotal
          ? { gridTemplateColumns: `repeat(${opcoes.length}, minmax(0, 1fr))` }
          : undefined
      }
    >
      {opcoes.map((op) => {
        const ativo = valor === op.valor;
        return (
          <button
            key={op.valor}
            type="button"
            aria-pressed={ativo}
            onClick={() => onChange(op.valor)}
            className={cn(
              "ui-touch-target rounded text-[11px] cursor-pointer whitespace-nowrap",
              isXs ? "min-h-7 px-2 py-1 text-xs" : "min-h-8 px-3 py-1 text-sm",
              ativo
                ? "bg-card text-foreground shadow-2xs font-semibold"
                : "text-muted-foreground font-medium hover:text-foreground"
            )}
          >
            {op.rotulo}
          </button>
        );
      })}
    </div>
  );
}
