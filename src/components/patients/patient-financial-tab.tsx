"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Ban,
  Check,
  Package,
  Plus,
  RotateCcw,
  Wallet,
  X,
} from "lucide-react";
import {
  cancelPackageAction,
  createPackageAction,
  markChargePaidAction,
  revertChargeToPendingAction,
} from "@/app/actions/financial";
import { Button } from "@/components/ui/button";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatCentsToBrl,
  formatCentsToBrlInput,
  parseBrlInputToCents,
} from "@/lib/format";
import { formatIsoDatePtBr } from "@/lib/schedule";
import { runOnlineMutation } from "@/lib/offline-mutation";
import { cn } from "@/lib/utils";
import type {
  ChargeStatus,
  PackageStatus,
  PatientFinancialOverview,
  PatientPackage,
} from "@/services/financial";

interface PatientFinancialTabProps {
  overview: PatientFinancialOverview;
  todayIso: string;
  packageDefaults: {
    totalConsultations: number;
    totalPriceCents: number;
  };
}

const PACKAGE_STATUS_LABELS: Record<PackageStatus, string> = {
  ativo: "Ativo",
  concluido: "Concluído",
  cancelado: "Cancelado",
};

const CHARGE_STATUS_LABELS: Record<ChargeStatus, string> = {
  pendente: "Pendente",
  paga: "Paga",
  cancelada: "Cancelada",
};

export function PatientFinancialTab({
  overview,
  todayIso,
  packageDefaults,
}: PatientFinancialTabProps) {
  const router = useRouter();

  const initialPackagePriceInput =
    packageDefaults.totalPriceCents > 0
      ? formatCentsToBrlInput(packageDefaults.totalPriceCents)
      : "";

  // New Package form
  const [showNewPackage, setShowNewPackage] = React.useState(false);
  const [totalConsultations, setTotalConsultations] = React.useState(() =>
    String(packageDefaults.totalConsultations),
  );
  const [totalPriceInput, setTotalPriceInput] = React.useState(
    () => initialPackagePriceInput,
  );
  const [referenceDate, setReferenceDate] = React.useState(todayIso);
  const [creatingPackage, setCreatingPackage] = React.useState(false);

  // Cancel Package inline dialog
  const [cancellingPkgId, setCancellingPkgId] = React.useState<string | null>(
    null,
  );
  const [cancelChargeAction, setCancelChargeAction] = React.useState<
    "cancel" | "adjust" | "keep"
  >("cancel");
  const [adjustedPriceInput, setAdjustedPriceInput] = React.useState("");
  const [submittingCancel, setSubmittingCancel] = React.useState(false);

  // Charge actions
  const [busyChargeId, setBusyChargeId] = React.useState<string | null>(null);
  const [editingPaidDateId, setEditingPaidDateId] = React.useState<
    string | null
  >(null);
  const [paidDateDraft, setPaidDateDraft] = React.useState(todayIso);

  const [error, setError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  async function handleCreatePackage(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);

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

    setCreatingPackage(true);
    try {
      const result = await runOnlineMutation(() =>
        createPackageAction({
          patientId: overview.patientId,
          totalConsultations: parsedCount,
          totalPriceCents: parsedCents,
          referenceDate,
        }),
      );
      if (result.status === "error") {
        setError(result.message);
        return;
      }
      setShowNewPackage(false);
      setTotalConsultations(String(packageDefaults.totalConsultations));
      setTotalPriceInput(initialPackagePriceInput);
      setReferenceDate(todayIso);
      setFeedback(result.message);
      router.refresh();
    } finally {
      setCreatingPackage(false);
    }
  }

  function startCancelPackage(pkg: PatientPackage) {
    setCancellingPkgId(pkg.id);
    setCancelChargeAction("cancel");
    setAdjustedPriceInput(
      formatCentsToBrlInput(pkg.charge?.amountCents ?? pkg.totalPriceCents),
    );
    setError(null);
    setFeedback(null);
  }

  async function handleConfirmCancelPackage(pkgId: string) {
    setError(null);
    setFeedback(null);

    let adjustedAmountCents: number | undefined;
    if (cancelChargeAction === "adjust") {
      const parsed = parseBrlInputToCents(adjustedPriceInput);
      if (parsed === null) {
        setError("Informe um valor válido para ajustar a Cobrança.");
        return;
      }
      adjustedAmountCents = parsed;
    }

    setSubmittingCancel(true);
    try {
      const result = await runOnlineMutation(() =>
        cancelPackageAction(pkgId, {
          chargeAction: cancelChargeAction,
          adjustedAmountCents,
        }),
      );
      if (result.status === "error") {
        setError(result.message);
        return;
      }
      setCancellingPkgId(null);
      setFeedback(result.message);
      router.refresh();
    } finally {
      setSubmittingCancel(false);
    }
  }

  async function handleMarkPaid(chargeId: string, paidAt?: string) {
    setBusyChargeId(chargeId);
    setError(null);
    setFeedback(null);
    try {
      const result = await runOnlineMutation(() =>
        markChargePaidAction(chargeId, { paidAt }),
      );
      if (result.status === "error") {
        setError(result.message);
        return;
      }
      setEditingPaidDateId(null);
      setFeedback(result.message);
      router.refresh();
    } finally {
      setBusyChargeId(null);
    }
  }

  async function handleRevertCharge(chargeId: string) {
    setBusyChargeId(chargeId);
    setError(null);
    setFeedback(null);
    try {
      const result = await runOnlineMutation(() =>
        revertChargeToPendingAction(chargeId),
      );
      if (result.status === "error") {
        setError(result.message);
        return;
      }
      setEditingPaidDateId(null);
      setFeedback(result.message);
      router.refresh();
    } finally {
      setBusyChargeId(null);
    }
  }

  return (
    <div className="space-y-6">
      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs text-danger"
        >
          {error}
        </p>
      ) : null}

      {feedback ? (
        <p
          role="status"
          className="rounded-lg border border-ok/30 bg-ok-soft px-3.5 py-2.5 text-xs text-ok"
        >
          {feedback}
        </p>
      ) : null}

      {/* Seção de Pacotes */}
      <section aria-label="Pacotes do Paciente" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Package
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <h3 className="text-sm font-semibold tracking-tight">Pacotes</h3>
            <span className="font-mono-tabular text-xs text-muted-foreground">
              ({overview.packages.length})
            </span>
          </div>

          <Button
            type="button"
            size="sm"
            variant={showNewPackage ? "outline" : "default"}
            onClick={() => {
              setShowNewPackage((prev) => !prev);
              setError(null);
              setFeedback(null);
            }}
          >
            {showNewPackage ? (
              <>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cancelar</span>
              </>
            ) : (
              <>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Novo Pacote</span>
              </>
            )}
          </Button>
        </div>

        {showNewPackage ? (
          <form
            onSubmit={handleCreatePackage}
            className="rounded-xl border border-border-strong bg-surface p-4 space-y-3"
          >
            <p className="text-xs font-semibold text-foreground">
              Contratar novo Pacote
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label
                  htmlFor="pkg-total-consultations"
                  className="text-xs"
                >
                  Quantidade de Consultas
                </Label>
                <Input
                  id="pkg-total-consultations"
                  type="number"
                  min={1}
                  max={200}
                  value={totalConsultations}
                  onChange={(e) => setTotalConsultations(e.target.value)}
                  className="h-9 text-xs font-mono-tabular"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="pkg-total-price" className="text-xs">
                  Valor total (R$)
                </Label>
                <Input
                  id="pkg-total-price"
                  value={totalPriceInput}
                  onChange={(e) => setTotalPriceInput(e.target.value)}
                  placeholder="Ex.: 1.200,00"
                  inputMode="decimal"
                  className="h-9 text-xs font-mono-tabular"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="pkg-reference-date" className="text-xs">
                  Data de referência
                </Label>
                <DatePickerInput
                  id="pkg-reference-date"
                  value={referenceDate}
                  onChange={setReferenceDate}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-[11px] text-muted-foreground">
                Será gerada automaticamente uma única Cobrança pendente pelo
                valor total.
              </p>
              <Button type="submit" size="sm" disabled={creatingPackage}>
                {creatingPackage ? "Contratando..." : "Contratar Pacote"}
              </Button>
            </div>
          </form>
        ) : null}

        {overview.packages.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-surface p-5 text-center text-xs text-muted-foreground">
            Nenhum Pacote contratado para este Paciente.
          </div>
        ) : (
          <div className="space-y-2.5">
            {overview.packages.map((pkg) => {
              const consumedPct = Math.min(
                100,
                Math.round((pkg.consumedCount / pkg.totalConsultations) * 100),
              );
              const reservedPct = Math.min(
                100 - consumedPct,
                Math.round((pkg.reservedCount / pkg.totalConsultations) * 100),
              );
              const isCancelling = cancellingPkgId === pkg.id;

              return (
                <article
                  key={pkg.id}
                  className="rounded-xl border border-border bg-surface p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold">
                          Pacote de {pkg.totalConsultations}{" "}
                          {pkg.totalConsultations === 1
                            ? "Consulta"
                            : "Consultas"}
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium",
                            pkg.status === "ativo"
                              ? "bg-ok-soft text-ok"
                              : pkg.status === "concluido"
                                ? "bg-consultorio-soft text-consultorio"
                                : "bg-surface-muted text-muted-foreground",
                          )}
                        >
                          {PACKAGE_STATUS_LABELS[pkg.status]}
                        </span>
                      </div>
                      <p className="font-mono-tabular text-xs text-muted-foreground">
                        Ref.: {formatIsoDatePtBr(pkg.referenceDate)} •{" "}
                        <span className="font-medium text-foreground">
                          {formatCentsToBrl(pkg.totalPriceCents)}
                        </span>
                        {pkg.charge ? (
                          <span>
                            {" "}
                            • Cobrança:{" "}
                            {CHARGE_STATUS_LABELS[pkg.charge.status]}
                          </span>
                        ) : null}
                      </p>
                    </div>

                    {pkg.status === "ativo" && !isCancelling ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => startCancelPackage(pkg)}
                        className="h-7 text-xs text-danger hover:bg-danger-soft hover:text-danger"
                      >
                        <Ban className="h-3 w-3" aria-hidden="true" />
                        <span>Cancelar Pacote</span>
                      </Button>
                    ) : null}
                  </div>

                  {/* Barra de progresso + saldos */}
                  <div className="space-y-1.5">
                    <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                      <div
                        className="bg-ok transition-all"
                        style={{ width: `${consumedPct}%` }}
                      />
                      <div
                        className="bg-consultorio/50 transition-all"
                        style={{ width: `${reservedPct}%` }}
                      />
                    </div>
                    <p className="font-mono-tabular text-[11px] text-muted-foreground">
                      {pkg.consumedCount} consumidas • {pkg.reservedCount}{" "}
                      agendadas •{" "}
                      <span className="font-semibold text-foreground">
                        {pkg.availableCount} livres
                      </span>{" "}
                      de {pkg.totalConsultations}
                    </p>
                  </div>

                  {isCancelling ? (
                    <div className="space-y-2.5 rounded-lg border border-danger-border bg-danger-soft/50 p-3 text-xs">
                      <p className="font-semibold text-danger">
                        Cancelar Pacote ativo
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Escolha como tratar a Cobrança vinculada a este Pacote:
                      </p>
                      <div className="space-y-1.5">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name={`cancel-pkg-${pkg.id}`}
                            checked={cancelChargeAction === "cancel"}
                            onChange={() => setCancelChargeAction("cancel")}
                          />
                          <span>Cancelar Cobrança do Pacote</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name={`cancel-pkg-${pkg.id}`}
                            checked={cancelChargeAction === "adjust"}
                            onChange={() => setCancelChargeAction("adjust")}
                          />
                          <span>Ajustar valor da Cobrança manualmente</span>
                        </label>
                        {cancelChargeAction === "adjust" ? (
                          <div className="pl-6 max-w-44">
                            <Input
                              value={adjustedPriceInput}
                              onChange={(e) =>
                                setAdjustedPriceInput(e.target.value)
                              }
                              placeholder="Ex.: 450,00"
                              inputMode="decimal"
                              className="h-8 bg-surface text-xs font-mono-tabular"
                            />
                          </div>
                        ) : null}
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            name={`cancel-pkg-${pkg.id}`}
                            checked={cancelChargeAction === "keep"}
                            onChange={() => setCancelChargeAction("keep")}
                          />
                          <span>Manter Cobrança sem alteração</span>
                        </label>
                      </div>
                      <div className="flex justify-end gap-2 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={submittingCancel}
                          onClick={() => setCancellingPkgId(null)}
                          className="h-7 text-xs"
                        >
                          Voltar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={submittingCancel}
                          onClick={() => void handleConfirmCancelPackage(pkg.id)}
                          className="h-7 bg-danger text-white dark:text-zinc-950 hover:opacity-90 text-xs"
                        >
                          {submittingCancel
                            ? "Cancelando..."
                            : "Confirmar cancelamento"}
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Seção de Cobranças */}
      <section aria-label="Cobranças do Paciente" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Wallet
              className="h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            <h3 className="text-sm font-semibold tracking-tight">Cobranças</h3>
            <span className="font-mono-tabular text-xs text-muted-foreground">
              ({overview.charges.length})
            </span>
          </div>
          {overview.pendingCount > 0 ? (
            <span className="font-mono-tabular text-xs font-medium text-warn">
              Em aberto: {formatCentsToBrl(overview.pendingTotalCents)}
            </span>
          ) : null}
        </div>

        {overview.charges.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-surface p-5 text-center text-xs text-muted-foreground">
            Nenhuma Cobrança registrada para este Paciente.
          </div>
        ) : (
          <div className="space-y-2">
            {overview.charges.map((charge) => {
              const isBusy = busyChargeId === charge.id;
              const isEditingPaidDate = editingPaidDateId === charge.id;

              return (
                <article
                  key={charge.id}
                  className="rounded-xl border border-border bg-surface p-3.5 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {charge.origin === "pacote" ? "Pacote" : "Avulsa"}
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold",
                            charge.status === "paga"
                              ? "bg-ok-soft text-ok"
                              : charge.status === "pendente"
                                ? "bg-warn-soft text-warn"
                                : "bg-surface-muted text-muted-foreground",
                          )}
                        >
                          {CHARGE_STATUS_LABELS[charge.status]}
                        </span>
                        <span className="truncate text-xs font-medium text-foreground">
                          {charge.description}
                        </span>
                      </div>

                      <p className="font-mono-tabular text-xs text-muted-foreground">
                        Ref.: {formatIsoDatePtBr(charge.referenceDate)} •{" "}
                        <span className="font-semibold text-foreground">
                          {formatCentsToBrl(charge.amountCents)}
                        </span>
                        {charge.status === "paga" && charge.paidAt ? (
                          <span>
                            {" "}
                            • Pago em {formatIsoDatePtBr(charge.paidAt)}
                          </span>
                        ) : null}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {charge.status === "pendente" ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyChargeId !== null}
                          onClick={() => void handleMarkPaid(charge.id)}
                          className="h-7 text-xs"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isBusy ? "..." : "Quitar"}</span>
                        </Button>
                      ) : null}

                      {charge.status === "paga" ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busyChargeId !== null}
                            onClick={() => {
                              setEditingPaidDateId(
                                isEditingPaidDate ? null : charge.id,
                              );
                              setPaidDateDraft(charge.paidAt ?? todayIso);
                            }}
                            className="h-7 text-xs"
                          >
                            Editar data
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busyChargeId !== null}
                            onClick={() => void handleRevertCharge(charge.id)}
                            className="h-7 text-xs"
                          >
                            <RotateCcw
                              className="h-3 w-3"
                              aria-hidden="true"
                            />
                            <span>{isBusy ? "..." : "Reverter"}</span>
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>

                  {isEditingPaidDate ? (
                    <div className="flex flex-wrap items-end gap-2 border-t border-border pt-2">
                      <div className="w-44 space-y-1">
                        <Label
                          htmlFor={`paid-at-${charge.id}`}
                          className="text-[11px]"
                        >
                          Data de pagamento
                        </Label>
                        <DatePickerInput
                          id={`paid-at-${charge.id}`}
                          value={paidDateDraft}
                          onChange={setPaidDateDraft}
                        />
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                          void handleMarkPaid(charge.id, paidDateDraft)
                        }
                        className="h-9 text-xs"
                      >
                        Salvar data
                      </Button>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
