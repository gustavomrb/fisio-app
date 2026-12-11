"use client";

import { Navigation } from "lucide-react";
import { getGoogleMapsUrl, getWazeUrl } from "@/lib/maps";
import { cn } from "@/lib/utils";

export function RouteShortcuts({
  address,
  compact = false,
}: {
  address: string;
  compact?: boolean;
}) {
  const linkClass = cn(
    "inline-flex items-center gap-1 rounded-md border border-domicilio-border bg-surface font-medium text-foreground transition-colors hover:bg-surface-muted whitespace-nowrap",
    compact ? "h-6 px-2 text-[10px]" : "h-7 px-2.5 text-[11px]",
  );

  return (
    <div className="inline-flex items-center gap-1.5">
      <a
        href={getGoogleMapsUrl(address)}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
        onClick={(e) => e.stopPropagation()}
      >
        <Navigation className="h-3 w-3 text-domicilio" aria-hidden="true" />
        <span>Maps</span>
      </a>
      <a
        href={getWazeUrl(address)}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
        onClick={(e) => e.stopPropagation()}
      >
        <Navigation className="h-3 w-3 text-domicilio" aria-hidden="true" />
        <span>Waze</span>
      </a>
    </div>
  );
}
