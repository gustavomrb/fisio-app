"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Package,
  RotateCcw,
  Wallet,
  X,
} from "lucide-react";
import {
  markChargePaidAction,
  revertChargeToPendingAction,
} from "@/app/actions/financial";
import {
  NewPackageModal,
  type PackagePatientOption,
} from "@/components/financial/new-package-modal";
import { Button } from "@/components/ui/button";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import { formatCentsToBrl } from "@/lib/format";
import { formatIsoDatePtBr, NEW_PACKAGE_EVENT } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import type {
  ChargeStatus,
  ChargeStatusFilter,
  CsvExportScope,
  MonthlyFinancialPanelData,
} from "@/services/financial";

export interface FilterPatientOption {
  id: string;
  name: string;
  status: "ativo" | "inativo";
}

interface FinancialPanelProps {
  panel: MonthlyFinancialPanelData;
  statusFilter: ChargeStatusFilter;
  patientIdFilter: string;
  patients: FilterPatientOption[];
  activePatients: PackagePatientOption[];
  todayIso: string;
  initialOpenNewPackage: boolean;
  packageDefaults: {
    totalConsultations: number;
    totalPriceCents: number;
  };
}

const MONTH_NAMES_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
] as const;

const STATUS_OPTIONS: readonly { value: ChargeStatusFilter; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "pendente", label: "Pendentes" },
  { value: "paga", label: "Pagas" },
  { value: "cancelada", label: "Canceladas" },
];

const CHARGE_STATUS_LABELS: Record<ChargeStatus, string> = {
  pendente: "Pendente",
  paga: "Paga",
  cancelada: "Cancelada",
};

function buildFinancialUrl(params: {
  year: number;
  month: number;
  status: ChargeStatusFilter;
  patientId: string;
}): string {
  const sp = new URLSearchParams();
  sp.set("year", String(params.year));
  sp.set("month", String(params.month));
  if (params.status !== "all") {
    sp.set("status", params.status);
  }
  if (params.patientId) {
    sp.set("patientId", params.patientId);
  }
  return `/financeiro?${sp.toString()}`;
}

function buildExportUrl(params: {
  scope: CsvExportScope;
  year: number;
  month: number;
  status: ChargeStatusFilter;
  patientId: string;
}): string {
  const sp = new URLSearchParams();
  sp.set("scope", params.scope);
  if (params.scope === "month") {
    sp.set("year", String(params.year));
    sp.set("month", String(params.month));
  } else if (params.scope === "year") {
    sp.set("year", String(params.year));
  }
  if (params.status !== "all") {
    sp.set("status", params.status);
  }
  if (params.patientId) {
    sp.set("patientId", params.patientId);
  }
  return `/api/financeiro/export?${sp.toString()}`;
}

export function FinancialPanel({
  panel,
  statusFilter,
  patientIdFilter,
  patients,
  activePatients,
  todayIso,
  initialOpenNewPackage,
  packageDefaults,
}: FinancialPanelProps) {
  const router = useRouter();
  const [todayYear, todayMonth] = todayIso.split("-").map(Number);

  const [newPackageOpen, setNewPackageOpen] = React.useState(
    initialOpenNewPackage,
  );
  const [exportMenuOpen, setExportMenuOpen] = React.useState(false);
  const exportMenuRef = React.useRef<HTMLDivElement | null>(null);

  const [busyChargeId, setBusyChargeId] = React.useState<string | null>(null);
  const [dateEditorChargeId, setDateEditorChargeId] = React.useState<
    string | null
  >(null);
  const [paidDateDraft, setPaidDateDraft] = React.useState(todayIso);
  const [error, setError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  React.useEffect(() => {
    function handleOpenNewPackage() {
      setNewPackageOpen(true);
    }
    window.addEventListener(NEW_PACKAGE_EVENT, handleOpenNewPackage);
    return () =>
      window.removeEventListener(NEW_PACKAGE_EVENT, handleOpenNewPackage);
  }, []);

  React.useEffect(() => {
    if (!exportMenuOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setExportMenuOpen(false);
    }
    function onClickOutside(e: MouseEvent) {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [exportMenuOpen]);

  function navigateTo(next: {
    year?: number;
    month?: number;
    status?: ChargeStatusFilter;
    patientId?: string;
  }) {
    const url = buildFinancialUrl({
      year: next.year ?? panel.year,
      month: next.month ?? panel.month,
      status: next.status ?? statusFilter,
      patientId: next.patientId ?? patientIdFilter,
    });
    router.push(url);
  }

  function shiftMonth(delta: number) {
    let nextMonth = panel.month + delta;
    let nextYear = panel.year;
    while (nextMonth < 1) {
      nextMonth += 12;
      nextYear -= 1;
    }
    while (nextMonth > 12) {
      nextMonth -= 12;
      nextYear += 1;
    }
    navigateTo({ year: nextYear, month: nextMonth });
  }

  async function handleQuickPay(chargeId: string, paidAt?: string) {
    setBusyChargeId(chargeId);
    setError(null);
    setFeedback(null);
    try {
      const result = await markChargePaidAction(
        chargeId,
        paidAt ? { paidAt } : undefined,
      );
      if (result.status === "error") {
        setError(result.message);
        return;
      }
      setDateEditorChargeId(null);
      setFeedback(result.message);
      router.refresh();
    } finally {
      setBusyChargeId(null);
    }
  }

  async function handleRevert(chargeId: string) {
    setBusyChargeId(chargeId);
    setError(null);
    setFeedback(null);
    try {
      const result = await revertChargeToPendingAction(chargeId);
      if (result.status === "error") {
        setError(result.message);
        return;
      }
      setDateEditorChargeId(null);
      setFeedback(result.message);
      router.refresh();
    } finally {
      setBusyChargeId(null);
    }
  }

  const isCurrentMonth =
    panel.year === todayYear && panel.month === todayMonth;
  const monthLabel = `${MONTH_NAMES_PT[panel.month - 1]} ${panel.year}`;

  const yearOptions = React.useMemo(() => {
    const minYear = Math.min(todayYear - 3, panel.year - 1);
    const maxYear = Math.max(todayYear + 2, panel.year + 1);
    const list: number[] = [];
    for (let y = minYear; y <= maxYear; y++) {
      list.push(y);
    }
    return list;
  }, [todayYear, panel.year]);

  const hasActiveFilters = statusFilter !== "all" || patientIdFilter !== "";

  return (
    <div className="space-y-5">
      {/* Cabeçalho com seletor de mês/ano e Exportar CSV */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-border bg-surface p-0.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Mês anterior"
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>

            <div className="flex items-center gap-1 px-1">
              <select
                aria-label="Selecionar mês"
                value={panel.month}
                onChange={(e) =>
                  navigateTo({ month: Number(e.target.value) })
                }
                className="h-8 rounded-md bg-transparent px-1.5 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                {MONTH_NAMES_PT.map((name, idx) => (
                  <option key={name} value={idx + 1}>
                    {name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Selecionar ano"
                value={panel.year}
                onChange={(e) => navigateTo({ year: Number(e.target.value) })}
                className="h-8 rounded-md bg-transparent px-1.5 font-mono-tabular text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Próximo mês"
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {!isCurrentMonth ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                navigateTo({ year: todayYear, month: todayMonth })
              }
            >
              Mês atual
            </Button>
          ) : null}
        </div>

        {/* Exportar CSV dropdown */}
        <div className="relative" ref={exportMenuRef}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setExportMenuOpen((prev) => !prev)}
            aria-expanded={exportMenuOpen}
            aria-haspopup="menu"
            className="w-full sm:w-auto gap-1.5"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Exportar CSV</span>
            <ChevronDown className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
          </Button>

          {exportMenuOpen ? (
            <div
              role="menu"
              aria-label="Opções de exportação CSV"
              className="absolute right-0 z-30 mt-1.5 w-60 rounded-lg border border-border bg-surface p-1.5 shadow-lg"
            >
              <p className="px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground">
                Respeita os filtros ativos de status e Paciente
              </p>

              <a
                role="menuitem"
                href={buildExportUrl({
                  scope: "month",
                  year: panel.year,
                  month: panel.month,
                  status: statusFilter,
                  patientId: patientIdFilter,
                })}
                download
                onClick={() => setExportMenuOpen(false)}
                className="flex items-center justify-between rounded-md px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted"
              >
                <span>Mês selecionado</span>
                <span className="font-mono-tabular text-[11px] text-muted-foreground">
                  {String(panel.month).padStart(2, "0")}/{panel.year}
                </span>
              </a>

              <a
                role="menuitem"
                href={buildExportUrl({
                  scope: "year",
                  year: panel.year,
                  month: panel.month,
                  status: statusFilter,
                  patientId: patientIdFilter,
                })}
                download
                onClick={() => setExportMenuOpen(false)}
                className="flex items-center justify-between rounded-md px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted"
              >
                <span>Ano selecionado</span>
                <span className="font-mono-tabular text-[11px] text-muted-foreground">
                  {panel.year}
                </span>
              </a>

              <a
                role="menuitem"
                href={buildExportUrl({
                  scope: "all",
                  year: panel.year,
                  month: panel.month,
                  status: statusFilter,
                  patientId: patientIdFilter,
                })}
                download
                onClick={() => setExportMenuOpen(false)}
                className="flex items-center justify-between rounded-md px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted"
              >
                <span>Todo o período</span>
                <span className="text-[11px] text-muted-foreground">Geral</span>
              </a>
            </div>
          ) : null}
        </div>
      </div>

      {/* 3 Indicadores Financeiros */}
      <section
        aria-label={`Indicadores financeiros de ${monthLabel}`}
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">
              Recebido no mês
            </p>
            <span className="inline-flex h-2 w-2 rounded-full bg-ok" aria-hidden="true" />
          </div>
          <p className="font-mono-tabular text-2xl font-semibold tracking-tight text-foreground">
            {formatCentsToBrl(panel.receivedInMonthCents)}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {panel.receivedInMonthCount}{" "}
            {panel.receivedInMonthCount === 1 ? "Cobrança paga" : "Cobranças pagas"}{" "}
            • pela data de pagamento
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">
              Previsto / A receber no mês
            </p>
            <span className="inline-flex h-2 w-2 rounded-full bg-warn" aria-hidden="true" />
          </div>
          <p className="font-mono-tabular text-2xl font-semibold tracking-tight text-foreground">
            {formatCentsToBrl(panel.expectedInMonthCents)}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {panel.expectedInMonthCount}{" "}
            {panel.expectedInMonthCount === 1
              ? "Cobrança pendente"
              : "Cobranças pendentes"}{" "}
            em {monthLabel}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-muted-foreground">
              Total em aberto geral
            </p>
            <Wallet
              className="h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
          </div>
          <p className="font-mono-tabular text-2xl font-semibold tracking-tight text-foreground">
            {formatCentsToBrl(panel.totalOpenAllTimeCents)}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {panel.totalOpenAllTimeCount}{" "}
            {panel.totalOpenAllTimeCount === 1
              ? "Cobrança pendente"
              : "Cobranças pendentes"}{" "}
            (todos os meses)
          </p>
        </div>
      </section>

      {/* Alertas de feedback / erro */}
      {error ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-xs text-danger"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Fechar aviso"
            className="cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {feedback ? (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-lg border border-ok/30 bg-ok-soft px-3.5 py-2.5 text-xs text-ok"
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Fechar aviso"
            className="cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Filtros da lista de Cobranças */}
      <section
        aria-label="Filtros de Cobranças"
        className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3.5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div
          role="group"
          aria-label="Filtrar por status"
          className="flex flex-wrap items-center gap-1"
        >
          {STATUS_OPTIONS.map((opt) => {
            const active = statusFilter === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => navigateTo({ status: opt.value })}
                aria-pressed={active}
                className={cn(
                  "rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar por Paciente"
            value={patientIdFilter}
            onChange={(e) => navigateTo({ patientId: e.target.value })}
            className="h-8 min-w-[200px] flex-1 sm:flex-none rounded-md border border-border bg-surface px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">Todos os Pacientes</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.status === "inativo" ? " (Inativo)" : ""}
              </option>
            ))}
          </select>

          {hasActiveFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => navigateTo({ status: "all", patientId: "" })}
              className="h-8 px-2 text-xs text-muted-foreground"
            >
              Limpar filtros
            </Button>
          ) : null}
        </div>
      </section>

      {/* Lista de Cobranças */}
      <section aria-label="Lista de Cobranças" className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-sm font-semibold tracking-tight">
            Cobranças de {monthLabel}
          </h2>
          <span className="font-mono-tabular text-xs text-muted-foreground">
            {panel.charges.length}{" "}
            {panel.charges.length === 1 ? "registro" : "registros"}
          </span>
        </div>

        {panel.charges.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-surface p-8 text-center space-y-2">
            <Wallet
              className="mx-auto h-6 w-6 text-muted-foreground/60"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-foreground">
              Nenhuma Cobrança encontrada
            </p>
            <p className="text-xs text-muted-foreground">
              {hasActiveFilters
                ? "Tente ajustar os filtros de status ou Paciente selecionados."
                : `Não há Cobranças registradas com referência em ${monthLabel}.`}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
            {panel.charges.map((charge) => {
              const isBusy = busyChargeId === charge.id;
              const isEditingDate = dateEditorChargeId === charge.id;

              return (
                <div key={charge.id} className="p-3.5 sm:p-4 space-y-2.5">
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/pacientes/${charge.patientId}?tab=financeiro`}
                          className="text-sm font-semibold text-foreground hover:underline truncate"
                        >
                          {charge.patientName}
                        </Link>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium",
                            charge.origin === "pacote"
                              ? "bg-consultorio-soft text-consultorio"
                              : "bg-surface-muted text-muted-foreground",
                          )}
                        >
                          {charge.origin === "pacote" ? (
                            <Package className="h-2.5 w-2.5" aria-hidden="true" />
                          ) : null}
                          <span>
                            {charge.origin === "pacote"
                              ? "Pacote"
                              : "Consulta avulsa"}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium",
                            charge.status === "paga"
                              ? "bg-ok-soft text-ok"
                              : charge.status === "cancelada"
                                ? "bg-surface-muted text-muted-foreground"
                                : "bg-warn-soft text-warn",
                          )}
                        >
                          {CHARGE_STATUS_LABELS[charge.status]}
                        </span>
                      </div>

                      <p className="text-xs text-muted-foreground">
                        {charge.description}
                      </p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-tabular text-[11px] text-muted-foreground">
                        <span>
                          Ref.: {formatIsoDatePtBr(charge.referenceDate)}
                        </span>
                        {charge.status === "paga" && charge.paidAt ? (
                          <span className="text-ok">
                            Pago em {formatIsoDatePtBr(charge.paidAt)}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <span
                        className={cn(
                          "font-mono-tabular text-sm font-semibold",
                          charge.status === "cancelada"
                            ? "text-muted-foreground line-through"
                            : "text-foreground",
                        )}
                      >
                        {formatCentsToBrl(charge.amountCents)}
                      </span>

                      {charge.status === "pendente" ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleQuickPay(charge.id)}
                            className="h-8 gap-1 px-2.5 text-xs"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{isBusy ? "Quitando..." : "Quitar"}</span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            title="Quitar com outra data de pagamento"
                            aria-label="Quitar com outra data de pagamento"
                            onClick={() => {
                              setDateEditorChargeId(
                                isEditingDate ? null : charge.id,
                              );
                              setPaidDateDraft(todayIso);
                            }}
                            className="h-8 w-8 p-0"
                          >
                            <Calendar
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </Button>
                        </div>
                      ) : charge.status === "paga" ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => {
                              setDateEditorChargeId(
                                isEditingDate ? null : charge.id,
                              );
                              setPaidDateDraft(charge.paidAt ?? todayIso);
                            }}
                            className="h-8 gap-1 px-2.5 text-xs"
                          >
                            <Calendar
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Data</span>
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isBusy}
                            onClick={() => handleRevert(charge.id)}
                            title="Reverter para pendente"
                            className="h-8 gap-1 px-2.5 text-xs text-muted-foreground hover:text-foreground"
                          >
                            <RotateCcw
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Reverter</span>
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {/* Editor inline de data de pagamento */}
                  {isEditingDate ? (
                    <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-surface-muted/50 p-3">
                      <div className="min-w-[180px] flex-1 space-y-1">
                        <label
                          htmlFor={`paid-date-${charge.id}`}
                          className="text-[11px] font-medium text-muted-foreground"
                        >
                          Data de pagamento
                        </label>
                        <DatePickerInput
                          id={`paid-date-${charge.id}`}
                          value={paidDateDraft}
                          onChange={setPaidDateDraft}
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy}
                          onClick={() =>
                            handleQuickPay(charge.id, paidDateDraft)
                          }
                          className="h-9 text-xs"
                        >
                          {charge.status === "paga"
                            ? "Salvar data"
                            : "Confirmar quitação"}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => setDateEditorChargeId(null)}
                          className="h-9 text-xs"
                        >
                          Cancelar
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {newPackageOpen ? (
        <NewPackageModal
          onClose={() => setNewPackageOpen(false)}
          onCreated={(msg) => setFeedback(msg)}
          activePatients={activePatients}
          defaultPatientId={patientIdFilter || undefined}
          todayIso={todayIso}
          packageDefaults={packageDefaults}
        />
      ) : null}
    </div>
  );
}
