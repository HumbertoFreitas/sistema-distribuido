import type { ComponentProps } from "react";
import { Button } from "./ui/button";
import { cn } from "@/shared/lib/utils";

export interface IconActionButtonProps extends Omit<ComponentProps<typeof Button>, "size" | "variant" | "aria-label"> {
  label: string;
  tone?: "neutral" | "destructive" | "warning";
  size?: "sm" | "md";
}

export function IconActionButton({ label, title, tone = "neutral", size = "md", className, ...props }: IconActionButtonProps) {
  return <Button {...props} aria-label={label} title={title ?? label} variant="ghost"
    size={size === "sm" ? "icon-sm" : "icon"}
    className={cn(tone === "destructive" && "text-destructive hover:bg-destructive/10 hover:text-destructive",
      tone === "warning" && "text-warning hover:bg-warning-subtle hover:text-warning", className)} />;
}
