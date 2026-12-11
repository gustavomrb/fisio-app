"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileText,
  MapPin,
  NotebookPen,
  Package,
  Pencil,
  Phone,
  Wallet,
  X,
} from "lucide-react";
import {
  cancelConsultationSeriesAction,
  updateConsultationStatusAction,
} from "@/app/actions/consultations";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatBrazilianPhone, formatCentsToBrl } from "@/lib/format";
import { formatDayPartsPtBr, formatIsoDatePtBr } from "@/lib/schedule";
import { runOnlineMutation } from "@/lib/offline-mutation";
import { cn } from "@/lib/utils";
import type {
  Consultation,
  ConsultationStatus,
} from "@/services/consultations";
import type { PatientClinicalSummary } from "@/services/medical-records";
import type { RecurrenceScope } from "@/services/recurrences";
import {
  CONSULTATION_STATUS_LABELS,
  CONSULTATION_TYPE_LABELS,
  ModalityBadge,
  RecurrenceBadge,
  RouteShortcuts,
  StatusBadge,
} from "./consultation-badges";

interface ConsultationDetailPanelProps {
  consultation: Consultation;
  clinicalSummary?: PatientClinicalSummary;
  onUpdated: (updated: Consultation) => void;
  onReschedule: (consultation: Consultation) => void;
  onEdit: (consultation: Consultation) => void;
  onClose?: () => void;
}

const ALL_STATUSES: ConsultationStatus[] = [
  "agendada",
  "realizada",
  "falta",
  "cancelada",
];

export function ConsultationDetailPanel({
  consultation,
  clinicalSummary,
  onUpdated,
  onReschedule,
  onEdit,
  onClose,
}: ConsultationDetailPanelProps) {
  const [pendingStatus, setPendingStatus] =
    React.useState<ConsultationStatus | null>(null);
  const [noteTarget, setNoteTarget] = React.useState<
    "falta" | "cancelada" | null
  >(null);
  const [statusNote, setStatusNote] = React.useState(
    consultation.statusNote ?? "",
  );
  const [confirmCancelScope, setConfirmCancelScope] = React.useState(false);
  const [assessmentExpanded, setAssessmentExpanded] = React.useState(false);
  const [expandedEvolutions, setExpandedEvolutions] = React.useState<
    Record<string, boolean>
  >({});
  const [financialWarning, setFinancialWarning] = React.useState<string | null>(
    consultation.financialWarning ?? null,
  );
  const [error, setError] = React.useState<string | null>(null);

  const dayParts = formatDayPartsPtBr(consultation.scheduledDate);
  const formattedPhone = consultation.patientPhone
    ? formatBrazilianPhone(consultation.patientPhone)
    : null;
  const telHref = formattedPhone
    ? `tel:${formattedPhone.replace(/[^\d+]/g, "")}`
    : null;

  async function applyStatus(
    nextStatus: ConsultationStatus,
    note?: string | null,
    options?: { askScope?: boolean; noShowWaived?: boolean },
  ) {
    if (
      nextStatus === "cancelada" &&
      consultation.recurrenceId &&
      options?.askScope
    ) {
      setConfirmCancelScope(true);
      setError(null);
      return;
    }

    setPendingStatus(nextStatus);
    setError(null);
    setFinancialWarning(null);
    try {
      const result = await runOnlineMutation(() =>
        updateConsultationStatusAction(consultation.id, {
          status: nextStatus,
          statusNote:
            nextStatus === "cancelada" || nextStatus === "falta"
              ? (note ?? null)
              : null,
          noShowWaived:
            nextStatus === "falta"
              ? (options?.noShowWaived ?? false)
              : undefined,
        }),
      );
      if (result.status === "success") {
        setFinancialWarning(result.consultation.financialWarning ?? null);
        onUpdated(result.consultation);
        if (nextStatus === "cancelada" || nextStatus === "falta") {
          setNoteTarget(nextStatus);
        } else {
          setNoteTarget(null);
        }
        setConfirmCancelScope(false);
      } else {
        setError(result.message);
      }
    } finally {
      setPendingStatus(null);
    }
  }

  async function applyScopedCancel(scope: RecurrenceScope) {
    setPendingStatus("cancelada");
    setError(null);
    setFinancialWarning(null);
    try {
      const result = await runOnlineMutation(() =>
        cancelConsultationSeriesAction(consultation.id, {
          scope,
          statusNote: statusNote.trim() ? statusNote.trim() : null,
        }),
      );
      if (result.status === "success") {
        setFinancialWarning(result.consultation.financialWarning ?? null);
        setConfirmCancelScope(false);
        setNoteTarget("cancelada");
        onUpdated(result.consultation);
      } else {
        setError(result.message);
      }
    } finally {
      setPendingStatus(null);
    }
  }

  const showNoteEditor =
    noteTarget !== null ||
    consultation.status === "cancelada" ||
    consultation.status === "falta";
  const activeNoteStatus: "cancelada" | "falta" =
    noteTarget ??
    (consultation.status === "falta" ? "falta" : "cancelada");

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <ModalityBadge modality={consultation.modality} />
            <StatusBadge status={consultation.status} />
            {consultation.recurrenceId ? <RecurrenceBadge /> : null}
          </div>
          <Link
            href={`/pacientes/${consultation.patientId}`}
            className="group inline-flex items-center gap-1.5 text-base font-semibold tracking-tight hover:underline underline-offset-4"
          >
            <span className="truncate">{consultation.patientName}</span>
            <ExternalLink
              className="h-3.5 w-3.5 shrink-0 text-muted-foreground group-hover:text-foreground"
              aria-hidden="true"
            />
          </Link>
          {formattedPhone && telHref ? (
            <div>
              <a
                href={telHref}
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground font-mono-tabular hover:text-foreground"
              >
                <Phone className="h-3 w-3" aria-hidden="true" />
                <span>{formattedPhone}</span>
              </a>
            </div>
          ) : null}
        </div>

        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar detalhes"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-surface-muted/60 p-3 text-xs">
        <div>
          <p className="text-[11px] text-muted-foreground">Data</p>
          <p className="font-medium capitalize">
            {dayParts.weekdayShort}, {formatIsoDatePtBr(consultation.scheduledDate)}
          </p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">Horário</p>
          <p className="font-mono-tabular font-medium">
            {consultation.startTime} – {consultation.endTime} (
            {consultation.durationMinutes} min)
          </p>
        </div>
        <div className="col-span-2 pt-1 border-t border-border/70 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] text-muted-foreground">Tipo</p>
            <p className="font-medium">
              {CONSULTATION_TYPE_LABELS[consultation.type]}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-muted-foreground">Financeiro</p>
            {consultation.packageId ? (
              <p className="inline-flex items-center gap-1 font-medium text-consultorio">
                <Package className="h-3 w-3" aria-hidden="true" />
                <span>Pacote</span>
              </p>
            ) : consultation.chargeStatus ? (
              <p className="inline-flex items-center gap-1 font-mono-tabular font-medium">
                <Wallet className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                <span>
                  {formatCentsToBrl(consultation.chargeAmountCents ?? 0)}
                </span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px]",
                    consultation.chargeStatus === "paga"
                      ? "bg-ok-soft text-ok"
                      : consultation.chargeStatus === "pendente"
                        ? "bg-warn-soft text-warn"
                        : "bg-surface-muted text-muted-foreground",
                  )}
                >
                  {consultation.chargeStatus === "paga"
                    ? "Paga"
                    : consultation.chargeStatus === "pendente"
                      ? "Pendente"
                      : "Cancelada"}
                </span>
              </p>
            ) : (
              <p className="font-medium text-muted-foreground">
                Cortesia (R$ 0,00)
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Endereço e atalhos de rota */}
      <div
        className={cn(
          "rounded-lg border p-3 text-xs space-y-2",
          consultation.modality === "domicilio"
            ? "border-domicilio-border bg-domicilio-soft/50"
            : "border-border bg-consultorio-soft/40",
        )}
      >
        <div className="flex items-start gap-2">
          <MapPin
            className={cn(
              "mt-0.5 h-3.5 w-3.5 shrink-0",
              consultation.modality === "domicilio"
                ? "text-domicilio"
                : "text-consultorio",
            )}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-foreground">
              {consultation.modality === "domicilio"
                ? consultation.addressOverride
                  ? "Endereço sobrescrito nesta Consulta"
                  : "Endereço do Paciente"
                : "Endereço do Consultório"}
            </p>
            <p className="text-muted-foreground break-words">
              {consultation.effectiveAddress || "Endereço não informado"}
            </p>
          </div>
        </div>

        {consultation.modality === "domicilio" &&
        consultation.effectiveAddress ? (
          <RouteShortcuts address={consultation.effectiveAddress} />
        ) : null}
      </div>

      {/* Desfecho em 1 toque (livremente reversível) */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">
          Desfecho (1 toque, reversível)
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          {ALL_STATUSES.map((st) => {
            const isCurrent = consultation.status === st;
            const isLoading = pendingStatus === st;
            return (
              <button
                key={st}
                type="button"
                disabled={pendingStatus !== null}
                onClick={() =>
                  void applyStatus(st, statusNote, { askScope: true })
                }
                className={cn(
                  "inline-flex h-8 items-center justify-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors cursor-pointer disabled:opacity-60",
                  isCurrent
                    ? st === "realizada"
                      ? "border-ok/40 bg-ok-soft text-ok"
                      : st === "falta"
                        ? "border-danger-border bg-danger-soft text-danger"
                        : st === "cancelada"
                          ? "border-border-strong bg-surface-muted text-foreground"
                          : "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-surface text-foreground hover:bg-surface-muted",
                )}
              >
                {isCurrent ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Clock className="h-3 w-3 opacity-50" aria-hidden="true" />
                )}
                <span>
                  {isLoading ? "..." : CONSULTATION_STATUS_LABELS[st]}
                </span>
              </button>
            );
          })}
        </div>

        {confirmCancelScope && consultation.recurrenceId ? (
          <div className="space-y-2.5 rounded-lg border border-border-strong bg-surface-muted/70 p-3 text-xs">
            <div className="space-y-0.5">
              <p className="font-medium text-foreground">
                Cancelar Consulta da Recorrência
              </p>
              <p className="text-[11px] text-muted-foreground">
                Escolha se deseja cancelar apenas esta Consulta ou também as
                próximas ainda agendadas (preservando o histórico já realizado).
              </p>
            </div>
            <Input
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              placeholder="Observação curta opcional"
              maxLength={500}
              className="h-8 text-xs bg-surface"
            />
            <div className="flex flex-col gap-1.5 sm:flex-row">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pendingStatus !== null}
                onClick={() => void applyScopedCancel("single")}
                className="flex-1 text-xs"
              >
                Só esta Consulta
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={pendingStatus !== null}
                onClick={() => void applyScopedCancel("this_and_following")}
                className="flex-1 bg-danger text-white dark:text-zinc-950 hover:opacity-90 text-xs"
              >
                Esta e as próximas
              </Button>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={pendingStatus !== null}
                onClick={() => setConfirmCancelScope(false)}
                className="text-[11px] font-medium text-muted-foreground hover:text-foreground cursor-pointer"
              >
                Voltar
              </button>
            </div>
          </div>
        ) : showNoteEditor ? (
          <div className="space-y-1.5 rounded-md border border-border bg-surface-muted/50 p-2.5">
            <label
              htmlFor={`status-note-${consultation.id}`}
              className="block text-[11px] font-medium text-muted-foreground"
            >
              Observação curta opcional ({CONSULTATION_STATUS_LABELS[activeNoteStatus]})
            </label>
            <div className="flex items-center gap-1.5">
              <Input
                id={`status-note-${consultation.id}`}
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="Ex.: paciente avisou que teve imprevisto"
                maxLength={500}
                className="h-8 text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pendingStatus !== null}
                onClick={() =>
                  void applyStatus(activeNoteStatus, statusNote, {
                    noShowWaived:
                      activeNoteStatus === "falta"
                        ? consultation.noShowWaived
                        : undefined,
                  })
                }
                className="h-8 shrink-0 text-xs"
              >
                Salvar nota
              </Button>
            </div>
          </div>
        ) : null}

        {consultation.status === "falta" ? (
          <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-muted/50 px-2.5 py-2 text-xs">
            <div className="min-w-0">
              <p className="font-medium text-foreground">
                {consultation.noShowWaived
                  ? "Falta abonada / isentada"
                  : consultation.packageId
                    ? "Falta consome crédito do Pacote (padrão)"
                    : "Falta cobrada (padrão)"}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {consultation.noShowWaived
                  ? consultation.packageId
                    ? "Vaga do Pacote liberada."
                    : "Cobrança pendente cancelada."
                  : "Você pode abonar esta falta se houver exceção."}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pendingStatus !== null}
              onClick={() =>
                void applyStatus("falta", statusNote, {
                  noShowWaived: !consultation.noShowWaived,
                })
              }
              className="h-7 shrink-0 text-[11px]"
            >
              {consultation.noShowWaived ? "Voltar a cobrar" : "Abonar falta"}
            </Button>
          </div>
        ) : null}

        {financialWarning ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-domicilio-border bg-warn-soft/70 p-2.5 text-xs text-warn"
          >
            <AlertTriangle
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <p className="leading-relaxed">{financialWarning}</p>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </div>

      {/* Resumo clínico imediato */}
      <section
        aria-label="Resumo clínico do Paciente"
        className="rounded-lg border border-border bg-surface-muted/40 p-3 space-y-2.5 text-xs"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <FileText
              className="h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            <span>Resumo clínico</span>
          </div>
          {clinicalSummary && clinicalSummary.pendingCount > 0 ? (
            <span className="inline-flex items-center rounded-full bg-warn-soft px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-warn">
              {clinicalSummary.pendingCount}{" "}
              {clinicalSummary.pendingCount === 1 ? "pendência" : "pendências"}
            </span>
          ) : null}
        </div>

        {clinicalSummary?.latestAssessment ? (
          <div className="rounded-md border border-border bg-surface p-2.5 space-y-1.5">
            <button
              type="button"
              onClick={() => setAssessmentExpanded((prev) => !prev)}
              aria-expanded={assessmentExpanded}
              className="flex w-full items-center justify-between gap-2 text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <ClipboardCheck
                  className="h-3.5 w-3.5 text-consultorio"
                  aria-hidden="true"
                />
                <span>Última Avaliação</span>
                <span className="font-mono-tabular text-[11px] font-normal text-muted-foreground">
                  {formatIsoDatePtBr(
                    clinicalSummary.latestAssessment.assessmentDate,
                  )}
                </span>
              </span>
              {assessmentExpanded ? (
                <ChevronUp
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              ) : (
                <ChevronDown
                  className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              )}
            </button>
            <p
              className={cn(
                "whitespace-pre-wrap break-words text-[11px] leading-relaxed text-muted-foreground",
                !assessmentExpanded && "line-clamp-2",
              )}
            >
              {clinicalSummary.latestAssessment.content}
            </p>
          </div>
        ) : (
          <p className="text-[11px] text-muted-foreground">
            Nenhuma Avaliação registrada ainda.
          </p>
        )}

        {clinicalSummary && clinicalSummary.recentEvolutions.length > 0 ? (
          <div className="space-y-1.5">
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
              <NotebookPen className="h-3 w-3" aria-hidden="true" />
              <span>
                Últimas Evoluções ({clinicalSummary.recentEvolutions.length})
              </span>
            </p>
            <div className="space-y-1.5">
              {clinicalSummary.recentEvolutions.map((ev) => {
                const isExpanded = Boolean(expandedEvolutions[ev.id]);
                return (
                  <div
                    key={ev.id}
                    className="rounded-md border border-border bg-surface px-2.5 py-2 space-y-1"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedEvolutions((prev) => ({
                          ...prev,
                          [ev.id]: !prev[ev.id],
                        }))
                      }
                      aria-expanded={isExpanded}
                      className="flex w-full items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <span className="font-mono-tabular text-[10px] font-medium text-muted-foreground">
                        {formatIsoDatePtBr(ev.consultation.scheduledDate)} •{" "}
                        {ev.consultation.startTime}
                      </span>
                      {isExpanded ? (
                        <ChevronUp
                          className="h-3 w-3 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      ) : (
                        <ChevronDown
                          className="h-3 w-3 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                    <p
                      className={cn(
                        "whitespace-pre-wrap break-words text-[11px] leading-relaxed text-foreground",
                        !isExpanded && "line-clamp-2",
                      )}
                    >
                      {ev.content}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        <Link
          href={`/pacientes/${consultation.patientId}?tab=prontuario`}
          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-border bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted"
        >
          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Abrir Prontuário completo</span>
          <ExternalLink className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
        </Link>
      </section>

      {/* Ações secundárias */}
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onReschedule(consultation)}
          className="flex-1"
        >
          <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Remarcar</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onEdit(consultation)}
          className="flex-1"
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Editar</span>
        </Button>
      </div>
    </div>
  );
}
