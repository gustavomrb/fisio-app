"use client";

import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "@/hooks/use-online-status";

export function OfflineBanner() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-center gap-2 border-b border-domicilio-border bg-warn-soft px-4 py-2 text-xs font-medium text-warn print:hidden"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        Sem conexão — você pode continuar digitando; alterações só serão salvas
        quando a internet voltar.
      </span>
    </div>
  );
}
