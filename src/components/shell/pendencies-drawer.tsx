"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  NotebookPen,
  Wallet,
  X,
} from "lucide-react";
import { markChargePaidAction } from "@/app/actions/financial";
import { Button } from "@/components/ui/button";
import { formatCentsToBrl } from "@/lib/format";
import { formatIsoDatePtBr } from "@/lib/schedule";
import { runOnlineMutation } from "@/lib/offline-mutation";
import { cn } from "@/lib/utils";
import type { GlobalPendenciesSummary } from "@/services/pendencies";

interface PendenciesDrawerProps {
  open: boolean;
  onClose: () => void;
  pendencies: GlobalPendenciesSummary;
}

type DrawerTab = "all" | "clinical" | "financial";

export function PendenciesDrawer({
  open,
  onClose,
  pendencies,
}: PendenciesDrawerProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<DrawerTab>("all");
  const [payingChargeId, setPayingChargeId] = React.useState<string | null>(
    null,
  );
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleQuickPay(chargeId: string) {
    setPayingChargeId(chargeId);
    setError(null);
    try {
      const result = await runOnlineMutation(() =>
        markChargePaidAction(chargeId),
      );
      if (result.status === "error") {
        setError(result.message);
        return;
      }
      router.refresh();
    } finally {
      setPayingChargeId(null);
    }
  }

  const showClinical = activeTab === "all" || activeTab === "clinical";
  const showFinancial = activeTab === "all" || activeTab === "financial";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pendencies-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-border bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3.5">
          <div className="flex items-center gap-2">
            <h2
              id="pendencies-drawer-title"
              className="text-sm font-semibold tracking-tight"
            >
              Pendências
            </h2>
            <span
              className={cn(
                "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 font-mono-tabular text-[11px] font-semibold",
                pendencies.totalCount > 0
                  ? "bg-warn-soft text-warn"
                  : "bg-surface-muted text-muted-foreground",
              )}
            >
              {pendencies.totalCount}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar gaveta de Pendências"
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Filter tabs */}
        {pendencies.totalCount > 0 ? (
          <div className="flex items-center gap-1 border-b border-border bg-surface-muted/40 px-4 py-2">
            {(
              [
                { id: "all", label: `Todas (${pendencies.totalCount})` },
                {
                  id: "clinical",
                  label: `Prontuário (${pendencies.clinicalCount})`,
                },
                {
                  id: "financial",
                  label: `Cobranças (${pendencies.financialCount})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-pressed={activeTab === tab.id}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                  activeTab === tab.id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        ) : null}

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {error ? (
            <div
              role="alert"
              className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger"
            >
              {error}
            </div>
          ) : null}

          {pendencies.totalCount === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center space-y-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-ok-soft text-ok">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-foreground">
                Tudo em dia!
              </p>
              <p className="max-w-xs text-xs text-muted-foreground">
                Não há Consultas realizadas sem registro clínico nem Cobranças
                pendentes de Consultas já realizadas.
              </p>
            </div>
          ) : (
            <>
              {/* Pendências Clínicas */}
              {showClinical ? (
                <section aria-label="Prontuário pendente" className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Prontuário pendente</span>
                    </h3>
                    <span className="font-mono-tabular text-xs text-muted-foreground">
                      {pendencies.clinicalCount}
                    </span>
                  </div>

                  {pendencies.clinical.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                      Nenhuma pendência de Prontuário.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {pendencies.clinical.map((item) => {
                        const isEval = item.requiredRecordType === "avaliacao";
                        return (
                          <div
                            key={item.consultationId}
                            className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-muted/40 p-3"
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <p className="truncate text-xs font-semibold text-foreground">
                                {item.patientName}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                <span className="font-mono-tabular">
                                  {formatIsoDatePtBr(item.scheduledDate)} •{" "}
                                  {item.startTime}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={cn(
                                    "font-medium",
                                    item.modality === "domicilio"
                                      ? "text-domicilio"
                                      : "text-consultorio",
                                  )}
                                >
                                  {item.modality === "domicilio"
                                    ? "Domicílio"
                                    : "Consultório"}
                                </span>
                              </div>
                              <p className="inline-flex items-center gap-1 text-[11px] font-medium text-warn">
                                {isEval ? (
                                  <ClipboardCheck
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <NotebookPen
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                )}
                                <span>
                                  {isEval
                                    ? "Avaliação pendente"
                                    : "Evolução pendente"}
                                </span>
                              </p>
                            </div>

                            <Link
                              href={`/pacientes/${item.patientId}?tab=prontuario`}
                              onClick={onClose}
                              className="inline-flex h-8 shrink-0 items-center rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted"
                            >
                              {isEval ? "Avaliar" : "Evoluir"}
                            </Link>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              ) : null}

              {/* Pendências Financeiras */}
              {showFinancial ? (
                <section aria-label="Cobranças pendentes" className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Cobranças pendentes</span>
                    </h3>
                    <span className="font-mono-tabular text-xs font-medium text-foreground">
                      {formatCentsToBrl(pendencies.financialTotalCents)}
                    </span>
                  </div>

                  {pendencies.financial.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                      Nenhuma Cobrança pendente de Consultas realizadas.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {pendencies.financial.map((item) => {
                        const isPaying = payingChargeId === item.chargeId;
                        return (
                          <div
                            key={item.chargeId}
                            className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-muted/40 p-3"
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-1.5">
                                <Link
                                  href={`/pacientes/${item.patientId}?tab=financeiro`}
                                  onClick={onClose}
                                  className="truncate text-xs font-semibold text-foreground hover:underline"
                                >
                                  {item.patientName}
                                </Link>
                                {item.consultationStatus === "falta" ? (
                                  <span className="shrink-0 rounded-full bg-warn-soft px-1.5 py-0.5 text-[10px] font-medium text-warn">
                                    Falta cobrada
                                  </span>
                                ) : null}
                              </div>
                              <p className="truncate text-[11px] text-muted-foreground">
                                {item.description}
                              </p>
                              <div className="flex items-center gap-2 font-mono-tabular text-[11px]">
                                <span className="text-muted-foreground">
                                  {formatIsoDatePtBr(item.referenceDate)}
                                </span>
                                <span className="font-semibold text-foreground">
                                  {formatCentsToBrl(item.amountCents)}
                                </span>
                              </div>
                            </div>

                            <Button
                              type="button"
                              size="sm"
                              disabled={isPaying}
                              onClick={() => handleQuickPay(item.chargeId)}
                              className="h-8 shrink-0 gap-1 px-2.5 text-xs"
                            >
                              <Check
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>{isPaying ? "..." : "Quitar"}</span>
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              ) : null}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs">
          <Link
            href="/financeiro?status=pendente"
            onClick={onClose}
            className="font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            Ver painel Financeiro →
          </Link>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Fechar
          </Button>
        </div>
      </div>
    </div>
  );
}
