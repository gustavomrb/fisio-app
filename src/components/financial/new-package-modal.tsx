"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Package, X } from "lucide-react";
import { createPackageAction } from "@/app/actions/financial";
import { Button } from "@/components/ui/button";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatCentsToBrlInput,
  parseBrlInputToCents,
} from "@/lib/format";
import { runOnlineMutation } from "@/lib/offline-mutation";

export interface PackagePatientOption {
  id: string;
  name: string;
}

interface NewPackageModalProps {
  onClose: () => void;
  onCreated?: (message: string) => void;
  activePatients: PackagePatientOption[];
  defaultPatientId?: string;
  todayIso: string;
  packageDefaults: {
    totalConsultations: number;
    totalPriceCents: number;
  };
}

export function NewPackageModal({
  onClose,
  onCreated,
  activePatients,
  defaultPatientId,
  todayIso,
  packageDefaults,
}: NewPackageModalProps) {
  const router = useRouter();

  const initialPriceInput =
    packageDefaults.totalPriceCents > 0
      ? formatCentsToBrlInput(packageDefaults.totalPriceCents)
      : "";

  const [patientId, setPatientId] = React.useState(() =>
    defaultPatientId && activePatients.some((p) => p.id === defaultPatientId)
      ? defaultPatientId
      : (activePatients[0]?.id ?? ""),
  );
  const [totalConsultations, setTotalConsultations] = React.useState(() =>
    String(packageDefaults.totalConsultations),
  );
  const [totalPriceInput, setTotalPriceInput] = React.useState(
    () => initialPriceInput,
  );
  const [referenceDate, setReferenceDate] = React.useState(todayIso);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!patientId) {
      setError("Selecione um Paciente para contratar o Pacote.");
      return;
    }

    const parsedCount = Number(totalConsultations);
    if (!Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 200) {
      setError("Informe uma quantidade válida de Consultas (entre 1 e 200).");
      return;
    }

    const parsedCents = parseBrlInputToCents(totalPriceInput);
    if (parsedCents === null) {
      setError("Informe um valor total válido em reais (ex.: 1.200,00).");
      return;
    }

    setSubmitting(true);
    try {
      const result = await runOnlineMutation(() =>
        createPackageAction({
          patientId,
          totalConsultations: parsedCount,
          totalPriceCents: parsedCents,
          referenceDate,
        }),
      );

      if (result.status === "error") {
        setError(result.message);
        return;
      }

      onCreated?.(result.message);
      onClose();
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-package-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-t-2xl border border-border bg-surface p-5 shadow-xl sm:rounded-xl">
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-border">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-surface-muted text-foreground">
              <Package className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="new-package-modal-title"
                className="text-sm font-semibold tracking-tight"
              >
                Novo Pacote
              </h2>
              <p className="text-xs text-muted-foreground">
                Gera automaticamente uma Cobrança única pelo valor total.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal de Novo Pacote"
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {activePatients.length === 0 ? (
          <div className="space-y-3 py-5 text-center">
            <p className="text-xs text-muted-foreground">
              Nenhum Paciente ativo encontrado. Cadastre um Paciente antes de
              contratar um Pacote.
            </p>
            <div className="flex justify-center gap-2">
              <Button variant="outline" size="sm" onClick={onClose}>
                Fechar
              </Button>
              <Link
                href="/pacientes/novo"
                className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90"
              >
                + Novo Paciente
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {error ? (
              <div
                role="alert"
                className="rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger"
              >
                {error}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="new-package-patient">Paciente</Label>
              <select
                id="new-package-patient"
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
                required
                className="flex h-9 w-full rounded-md border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {activePatients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="new-package-count">Qtd. de Consultas</Label>
                <Input
                  id="new-package-count"
                  type="number"
                  min={1}
                  max={200}
                  step={1}
                  value={totalConsultations}
                  onChange={(e) => setTotalConsultations(e.target.value)}
                  required
                  className="font-mono-tabular"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="new-package-price">Valor total (R$)</Label>
                <Input
                  id="new-package-price"
                  type="text"
                  inputMode="decimal"
                  placeholder="1.200,00"
                  value={totalPriceInput}
                  onChange={(e) => setTotalPriceInput(e.target.value)}
                  required
                  className="font-mono-tabular"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-package-ref-date">Data de referência</Label>
              <DatePickerInput
                id="new-package-ref-date"
                value={referenceDate}
                onChange={setReferenceDate}
                required
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onClose}
                disabled={submitting}
              >
                Cancelar
              </Button>
              <Button type="submit" size="sm" disabled={submitting}>
                {submitting ? "Salvando..." : "Contratar Pacote"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
