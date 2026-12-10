"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { PatientStatus } from "@/services/patients";

interface PatientListFiltersProps {
  initialSearch: string;
  initialStatus: PatientStatus;
  counts: {
    ativo: number;
    inativo: number;
  };
}

export function PatientListFilters({
  initialSearch,
  initialStatus,
  counts,
}: PatientListFiltersProps) {
  const router = useRouter();
  const [search, setSearch] = React.useState(initialSearch);
  const [isPending, startTransition] = React.useTransition();

  const navigate = React.useCallback(
    (nextSearch: string, nextStatus: PatientStatus) => {
      const params = new URLSearchParams();
      if (nextStatus !== "ativo") {
        params.set("status", nextStatus);
      }
      if (nextSearch.trim()) {
        params.set("q", nextSearch.trim());
      }
      const query = params.toString();
      startTransition(() => {
        router.replace(query ? `/pacientes?${query}` : "/pacientes");
      });
    },
    [router],
  );

  React.useEffect(() => {
    if (search === initialSearch) return;
    const timeoutId = setTimeout(() => {
      navigate(search, initialStatus);
    }, 250);
    return () => clearTimeout(timeoutId);
  }, [search, initialSearch, initialStatus, navigate]);

  function handleStatusChange(nextStatus: PatientStatus) {
    if (nextStatus === initialStatus) return;
    navigate(search, nextStatus);
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="relative flex-1 max-w-md">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar Paciente por nome..."
          aria-label="Buscar Paciente por nome"
          className="pl-9 pr-9"
        />
        {search ? (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              navigate("", initialStatus);
            }}
            aria-label="Limpar busca"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div
        role="tablist"
        aria-label="Filtrar Pacientes por status"
        className="inline-grid grid-cols-2 rounded-lg border border-border bg-surface-muted p-1 text-xs font-medium"
      >
        <button
          type="button"
          role="tab"
          aria-selected={initialStatus === "ativo"}
          disabled={isPending}
          onClick={() => handleStatusChange("ativo")}
          className={cn(
            "inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 transition-colors cursor-pointer",
            initialStatus === "ativo"
              ? "bg-surface text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <span>Ativos</span>
          <span className="font-mono-tabular text-[11px] opacity-75">
            {counts.ativo}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={initialStatus === "inativo"}
          disabled={isPending}
          onClick={() => handleStatusChange("inativo")}
          className={cn(
            "inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 transition-colors cursor-pointer",
            initialStatus === "inativo"
              ? "bg-surface text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <span>Inativos</span>
          <span className="font-mono-tabular text-[11px] opacity-75">
            {counts.inativo}
          </span>
        </button>
      </div>
    </div>
  );
}
