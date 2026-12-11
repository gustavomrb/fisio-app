"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, Package, Wallet, X } from "lucide-react";
import { markChargePaidAction } from "@/app/actions/financial";
import { Button } from "@/components/ui/button";
import { formatCentsToBrl } from "@/lib/format";
import { runOnlineMutation } from "@/lib/offline-mutation";
import { formatIsoDatePtBr } from "@/lib/schedule";
import type { Charge, PatientPackage } from "@/services/financial";

interface PatientFinancialHeaderBadgeProps {
  patientId: string;
  activePackages: PatientPackage[];
  totalAvailableSlots: number;
  pendingCharges: Charge[];
  pendingTotalCents: number;
}

export function PatientFinancialHeaderBadge({
  patientId,
  activePackages,
  totalAvailableSlots,
  pendingCharges,
  pendingTotalCents,
}: PatientFinancialHeaderBadgeProps) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [payingId, setPayingId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function onClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [open]);

  async function handleQuickPay(chargeId: string) {
    setPayingId(chargeId);
    setError(null);
    try {
      const result = await runOnlineMutation(() =>
        markChargePaidAction(chargeId),
      );
      if (result.status === "error") {
        setError(result.message);
        return;
      }
      if (pendingCharges.length <= 1) {
        setOpen(false);
      }
      router.refresh();
    } finally {
      setPayingId(null);
    }
  }

  const pendingCount = pendingCharges.length;

  const packageSummaryLabel =
    activePackages.length === 1
      ? `Pacote: ${activePackages[0].availableCount}/${activePackages[0].totalConsultations} livres`
      : activePackages.length > 1
        ? `${activePackages.length} Pacotes (${totalAvailableSlots} livres)`
        : null;

  const pendingListContent = (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-foreground">
            Cobranças pendentes ({pendingCount})
          </p>
          <p className="font-mono-tabular text-[11px] text-muted-foreground">
            Total em aberto: {formatCentsToBrl(pendingTotalCents)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Fechar lista de Cobranças pendentes"
          className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground cursor-pointer"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      <div className="max-h-64 space-y-1.5 overflow-y-auto">
        {pendingCharges.map((charge) => {
          const isPaying = payingId === charge.id;
          return (
            <div
              key={charge.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/50 px-2.5 py-2 text-xs"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-foreground">
                  {charge.description}
                </p>
                <p className="font-mono-tabular text-[11px] text-muted-foreground">
                  {formatIsoDatePtBr(charge.referenceDate)} •{" "}
                  <span className="font-semibold text-foreground">
                    {formatCentsToBrl(charge.amountCents)}
                  </span>
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={payingId !== null}
                onClick={() => void handleQuickPay(charge.id)}
                className="h-7 shrink-0 px-2.5 text-[11px]"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
                <span>{isPaying ? "..." : "Quitar"}</span>
              </Button>
            </div>
          );
        })}
      </div>

      <Link
        href={`/pacientes/${patientId}?tab=financeiro`}
        onClick={() => setOpen(false)}
        className="block text-center text-[11px] font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground"
      >
        Ver todos os Pacotes &amp; Cobranças
      </Link>
    </div>
  );

  return (
    <div
      ref={containerRef}
      className="relative flex flex-wrap items-center gap-2 pt-1"
    >
      {packageSummaryLabel ? (
        <Link
          href={`/pacientes/${patientId}?tab=financeiro`}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-muted px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-surface-muted/80"
        >
          <Package className="h-3 w-3 text-consultorio" aria-hidden="true" />
          <span className="font-mono-tabular">{packageSummaryLabel}</span>
        </Link>
      ) : null}

      {pendingCount === 0 ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2.5 py-1 text-[11px] font-medium text-ok">
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          <span>Em dia</span>
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          className="inline-flex items-center gap-1.5 rounded-full border border-domicilio-border bg-warn-soft px-2.5 py-1 text-[11px] font-semibold text-warn transition-opacity hover:opacity-90 cursor-pointer"
        >
          <Wallet className="h-3 w-3" aria-hidden="true" />
          <span className="font-mono-tabular">
            Aberto {formatCentsToBrl(pendingTotalCents)} ({pendingCount})
          </span>
        </button>
      )}

      {/* Desktop Popover */}
      {open && pendingCount > 0 ? (
        <div
          role="dialog"
          aria-label="Quitação rápida de Cobranças pendentes"
          className="hidden md:block absolute left-0 top-full z-40 mt-2 w-88 rounded-xl border border-border-strong bg-surface p-3.5 shadow-lg"
        >
          {pendingListContent}
        </div>
      ) : null}

      {/* Mobile Bottom Sheet */}
      {open && pendingCount > 0 ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Quitação rápida de Cobranças pendentes"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl border-t border-border bg-surface p-4 pb-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border-strong" />
            {pendingListContent}
          </div>
        </div>
      ) : null}
    </div>
  );
}
