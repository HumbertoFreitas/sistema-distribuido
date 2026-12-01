import * as React from "react";
import { useRef } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/shared/lib/utils";

export interface SearchInputProps {
  valor: string;
  onChange: (valor: string) => void;
  placeholder?: string;
  ariaLabel: string;
  tamanho?: "xs" | "sm" | "md";
  onLimpar?: () => void;
  exibirLimparSempre?: boolean;
  onEscape?: () => void;
  autoFocus?: boolean;
  maxLength?: number;
  className?: string;
}

export const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
  (
    {
      valor,
      onChange,
      placeholder = "Buscar...",
      ariaLabel,
      tamanho = "md",
      onLimpar,
      exibirLimparSempre = false,
      onEscape,
      autoFocus = false,
      maxLength,
      className,
    },
    ref
  ) => {
    const campoRef = useRef<HTMLInputElement>(null);
    const isMd = tamanho === "md";

    const atribuirRef = (el: HTMLInputElement | null) => {
      campoRef.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    };

    const handleLimpar = () => {
      campoRef.current?.focus();
      if (onLimpar) {
        onLimpar();
      } else {
        onChange("");
      }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.nativeEvent.isComposing) return;
      if (e.key === "Escape") {
        if (onEscape) {
          onEscape();
        } else if (valor) {
          e.preventDefault();
          handleLimpar();
        } else {
          e.currentTarget.blur();
        }
      }
    };

    const tamanhoClasse =
      tamanho === "xs"
        ? "ui-touch-target pl-8 pr-12 sm:min-h-7 sm:text-xs"
        : tamanho === "sm"
          ? "ui-touch-target pl-8 pr-12 sm:min-h-9 sm:text-sm"
          : "pl-9 pr-12 py-2";

    return (
      <search aria-label={ariaLabel} className={cn("relative flex items-center", className)}>
        <Search
          aria-hidden="true"
          className={cn(
            "text-muted-foreground absolute pointer-events-none shrink-0",
            isMd ? "w-4 h-4 left-3" : "w-3.5 h-3.5 left-2.5"
          )}
        />
        <input
          ref={atribuirRef}
          type="search"
          aria-label={ariaLabel}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={valor}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoFocus={autoFocus}
          maxLength={maxLength}
          className={cn(
            "min-h-11 w-full rounded-lg bg-card border border-input text-base text-foreground placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden",
            tamanhoClasse
          )}
        />
        {(valor || exibirLimparSempre) && (
          <button
            type="button"
            onClick={handleLimpar}
            aria-label="Limpar busca"
            className={cn(
              "absolute right-0.5 min-h-10 min-w-10 text-muted-foreground hover:text-foreground cursor-pointer rounded flex items-center justify-center ui-touch-target"
            )}
          >
            <X aria-hidden="true" className={isMd ? "w-3.5 h-3.5" : "w-3 h-3"} />
          </button>
        )}
      </search>
    );
  }
);

SearchInput.displayName = "SearchInput";

export default SearchInput;
