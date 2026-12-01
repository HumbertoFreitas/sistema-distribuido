import * as React from "react";
import { cn } from "@/shared/lib/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  errorId?: string;
  helperText?: string;
  icon?: React.ReactNode;
  acaoDireita?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, errorId, helperText, icon, acaoDireita, id, type = "text",
    "aria-describedby": descricaoExterna, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id || generatedId;
    const resolvedErrorId = errorId || (inputId + "-erro");
    const helperId = inputId + "-ajuda";
    const describedBy = [descricaoExterna, error ? resolvedErrorId : helperText ? helperId : undefined]
      .filter(Boolean).join(" ") || undefined;

    return (
      <div className="space-y-1.5 w-full">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-sm font-semibold text-muted-foreground"
          >
            {label}
            {props.required && <span aria-hidden="true" className="text-destructive ml-1">*</span>}
          </label>
        )}

        <div className="relative">
          {icon && (
            <div className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none flex items-center justify-center">
              {icon}
            </div>
          )}

          <input
            ref={ref}
            id={inputId}
            type={type}
            aria-invalid={!!error}
            aria-describedby={describedBy}
            className={cn(
              "min-h-11 w-full rounded-lg border border-input bg-card px-3 py-2.5 text-base text-foreground placeholder:text-muted-foreground disabled:opacity-50 disabled:cursor-not-allowed",
              icon ? "pl-10" : "px-4",
              acaoDireita && "pr-14",
              error && "border-destructive",
              className
            )}
            {...props}
          />

          {acaoDireita}
        </div>

        {error ? (
          <p id={resolvedErrorId} className="text-xs text-destructive font-medium mt-1">{error}</p>
        ) : helperText ? (
          <p id={helperId} className="text-xs text-muted-foreground mt-1">{helperText}</p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = "Input";
