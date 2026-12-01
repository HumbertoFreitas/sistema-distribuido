import { X } from "lucide-react";
import { Button } from "@/shared/components/ui/button";

export function StatusToast({ message, onClose }: { message: string; onClose: () => void }) {
  return <div role="status" aria-live="polite" className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3 text-sm shadow-lg">
    <span>{message}</span><Button variant="ghost" size="icon" aria-label="Fechar aviso" onClick={onClose}><X aria-hidden="true" /></Button>
  </div>;
}
