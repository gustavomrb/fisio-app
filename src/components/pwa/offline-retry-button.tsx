"use client";

import * as React from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function OfflineRetryButton() {
  const [retrying, setRetrying] = React.useState(false);

  function handleRetry() {
    setRetrying(true);
    window.location.reload();
  }

  return (
    <Button
      type="button"
      onClick={handleRetry}
      disabled={retrying}
      className="w-full sm:w-auto"
    >
      <RefreshCw
        className={`h-4 w-4 ${retrying ? "animate-spin" : ""}`}
        aria-hidden="true"
      />
      <span>{retrying ? "Reconectando..." : "Tentar novamente"}</span>
    </Button>
  );
}
