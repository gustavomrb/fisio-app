"use client";

import * as React from "react";
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  MapPin,
  Plus,
  RotateCcw,
  Route,
} from "lucide-react";
import { updateConsultationStatusAction } from "@/app/actions/consultations";
import { runOnlineMutation } from "@/lib/offline-mutation";
import { Button } from "@/components/ui/button";
import {
  computeFreeGaps,
  formatDayPartsPtBr,
  getShiftForTime,
  getWeekDates,
  SCHEDULE_SHIFTS,
} from "@/lib/schedule";
import { cn } from "@/lib/utils";
import type {
  Consultation,
  ConsultationStatus,
} from "@/services/consultations";
import type { PatientClinicalSummary } from "@/services/medical-records";
import {
  CONSULTATION_TYPE_LABELS,
  ModalityBadge,
  RecurrenceBadge,
  RouteShortcuts,
  SHIFT_ICONS,
  StatusBadge,
} from "./consultation-badges";
import { ConsultationDetailPanel } from "./consultation-detail-panel";

interface AgendaDayViewProps {
  selectedDate: string;
  todayIso: string;
  modalityFilter: "todas" | "consultorio" | "domicilio";
  consultations: Consultation[];
  allDayConsultations: Consultation[];
  clinicalSummaries: Record<string, PatientClinicalSummary>;
  scheduleStartHour: number;
  scheduleEndHour: number;
  selectedId: string | null;
  onSelectDate: (date: string) => void;
  onSelectConsultation: (consultation: Consultation) => void;
  onOpenMobileDetail: (consultation: Consultation) => void;
  onOpenCreate: (date: string, startTime: string) => void;
  onOpenReschedule: (consultation: Consultation) => void;
  onOpenEdit: (consultation: Consultation) => void;
  onConsultationUpdated: (updated: Consultation) => void;
}

export function AgendaDayView({
  selectedDate,
  todayIso,
  modalityFilter,
  consultations,
  allDayConsultations,
  clinicalSummaries,
  scheduleStartHour,
  scheduleEndHour,
  selectedId,
  onSelectDate,
  onSelectConsultation,
  onOpenMobileDetail,
  onOpenCreate,
  onOpenReschedule,
  onOpenEdit,
  onConsultationUpdated,
}: AgendaDayViewProps) {
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [quickError, setQuickError] = React.useState<string | null>(null);
  const weekDates = React.useMemo(
    () => getWeekDates(selectedDate),
    [selectedDate],
  );

  const nextConsultation = React.useMemo(
    () => consultations.find((c) => c.status === "agendada") ?? null,
    [consultations],
  );

  const selectedConsultation = React.useMemo(() => {
    if (selectedId) {
      const found = consultations.find((c) => c.id === selectedId);
      if (found) return found;
    }
    return nextConsultation ?? consultations[0] ?? null;
  }, [consultations, selectedId, nextConsultation]);

  const activeDomicilios = React.useMemo(() => {
    if (modalityFilter === "consultorio") return [];
    return allDayConsultations.filter(
      (c) =>
        c.modality === "domicilio" &&
        (c.status === "agendada" || c.status === "realizada"),
    );
  }, [allDayConsultations, modalityFilter]);

  const freeGaps = React.useMemo(
    () =>
      computeFreeGaps(allDayConsultations, scheduleStartHour, scheduleEndHour),
    [allDayConsultations, scheduleStartHour, scheduleEndHour],
  );

  async function quickStatus(
    consultation: Consultation,
    status: ConsultationStatus,
  ) {
    setBusyId(consultation.id);
    setQuickError(null);
    try {
      const result = await runOnlineMutation(() =>
        updateConsultationStatusAction(consultation.id, {
          status,
        }),
      );
      if (result.status === "success") {
        onConsultationUpdated(result.consultation);
      } else {
        setQuickError(result.message);
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {quickError ? (
        <div
          role="alert"
          className="rounded-lg border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs text-danger"
        >
          {quickError}
        </div>
      ) : null}
      {/* Pílulas rápidas dos dias da semana */}
      <div
        className="grid grid-cols-7 gap-1.5"
        role="tablist"
        aria-label="Dias da semana"
      >
        {weekDates.map((isoDate) => {
          const parts = formatDayPartsPtBr(isoDate);
          const isSelected = isoDate === selectedDate;
          const isToday = isoDate === todayIso;
          return (
            <button
              key={isoDate}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => onSelectDate(isoDate)}
              className={cn(
                "flex flex-col items-center justify-center rounded-lg border px-1 py-2 text-center transition-colors cursor-pointer",
                isSelected
                  ? "border-primary bg-primary text-primary-foreground"
                  : isToday
                    ? "border-consultorio/40 bg-consultorio-soft/60 text-consultorio hover:bg-consultorio-soft"
                    : "border-border bg-surface text-foreground hover:bg-surface-muted",
              )}
            >
              <span className="text-[10px] font-medium uppercase opacity-75">
                {parts.weekdayShort}
              </span>
              <span className="font-mono-tabular text-sm font-semibold">
                {String(parts.dayNumber).padStart(2, "0")}
              </span>
            </button>
          );
        })}
      </div>

      {/* Painel dividido (master-detail) no desktop */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.15fr_0.85fr] lg:items-start">
        <div className="space-y-4">
          {/* Cartão de destaque: Próxima Consulta */}
          {nextConsultation ? (
            <section
              aria-label="Próxima Consulta"
              className={cn(
                "rounded-xl border p-4 shadow-xs transition-colors",
                nextConsultation.modality === "domicilio"
                  ? "border-domicilio-border bg-domicilio-soft/60"
                  : "border-border bg-surface",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Próxima Consulta</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <ModalityBadge modality={nextConsultation.modality} compact />
                  <StatusBadge status={nextConsultation.status} />
                </div>
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSelectConsultation(nextConsultation);
                    onOpenMobileDetail(nextConsultation);
                  }}
                  className="text-left text-base font-semibold tracking-tight hover:underline underline-offset-4 cursor-pointer"
                >
                  {nextConsultation.patientName}
                </button>
                <span className="font-mono-tabular text-sm font-semibold">
                  {nextConsultation.startTime} – {nextConsultation.endTime}
                </span>
              </div>

              <p className="mt-1 text-xs text-muted-foreground">
                {CONSULTATION_TYPE_LABELS[nextConsultation.type]} ·{" "}
                {nextConsultation.durationMinutes} min
                {nextConsultation.effectiveAddress
                  ? ` · ${nextConsultation.effectiveAddress}`
                  : ""}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-3">
                {nextConsultation.status === "agendada" ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyId === nextConsultation.id}
                      onClick={() =>
                        void quickStatus(nextConsultation, "realizada")
                      }
                      className="h-7 bg-ok text-white dark:text-zinc-950 hover:opacity-90 text-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Realizada</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => onOpenReschedule(nextConsultation)}
                      className="h-7 text-xs"
                    >
                      <CalendarClock
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      <span>Remarcar</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyId === nextConsultation.id}
                      onClick={() =>
                        void quickStatus(nextConsultation, "falta")
                      }
                      className="h-7 text-xs text-danger hover:text-danger"
                    >
                      Falta
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyId === nextConsultation.id}
                    onClick={() =>
                      void quickStatus(nextConsultation, "agendada")
                    }
                    className="h-7 text-xs"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>Voltar para Agendada</span>
                  </Button>
                )}

                {nextConsultation.modality === "domicilio" &&
                nextConsultation.effectiveAddress ? (
                  <div className="ml-auto">
                    <RouteShortcuts
                      address={nextConsultation.effectiveAddress}
                      compact
                    />
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}

          {/* Faixa cronológica da rota de domicílios do dia */}
          {activeDomicilios.length > 0 ? (
            <section
              aria-label="Rota de domicílios do dia"
              className="rounded-xl border border-domicilio-border bg-domicilio-soft/50 p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-domicilio">
                <span className="inline-flex items-center gap-1.5">
                  <Route className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Rota de domicílios ({activeDomicilios.length})
                  </span>
                </span>
                <span className="text-[11px] font-normal opacity-80">
                  Ordem cronológica
                </span>
              </div>

              <ol className="space-y-1.5">
                {activeDomicilios.map((item, idx) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-domicilio-border/60 bg-surface/80 px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-tabular font-semibold text-domicilio">
                          {idx + 1}. {item.startTime}
                        </span>
                        <span className="truncate font-medium text-foreground">
                          {item.patientName}
                        </span>
                      </div>
                      <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-muted-foreground">
                        <MapPin
                          className="h-3 w-3 shrink-0 text-domicilio"
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          {item.effectiveAddress || "Endereço não informado"}
                        </span>
                      </p>
                    </div>
                    {item.effectiveAddress ? (
                      <RouteShortcuts address={item.effectiveAddress} compact />
                    ) : null}
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          {/* Fluxo agrupado por turnos (Manhã, Tarde, Noite) com chips de intervalo livre */}
          <div className="space-y-4">
            {SCHEDULE_SHIFTS.map((shift) => {
              const ShiftIcon = SHIFT_ICONS[shift.key];
              const shiftItems = consultations.filter(
                (c) => getShiftForTime(c.startTime) === shift.key,
              );
              const shiftGaps = freeGaps.filter((g) => g.shift === shift.key);

              return (
                <section
                  key={shift.key}
                  aria-label={`Turno ${shift.label}`}
                  className="space-y-2"
                >
                  <div className="flex items-center justify-between px-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      <ShiftIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{shift.label}</span>
                      <span className="font-mono-tabular font-normal">
                        ({shiftItems.length})
                      </span>
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      {shift.rangeLabel}
                    </span>
                  </div>

                  {shiftItems.length === 0 && shiftGaps.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border bg-surface/50 px-3 py-2.5 text-xs text-muted-foreground">
                      Sem Consultas neste turno.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {shiftItems.map((c) => {
                        const isSelected = selectedConsultation?.id === c.id;
                        const isDom = c.modality === "domicilio";
                        const isCancelled = c.status === "cancelada";

                        return (
                          <div
                            key={c.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              onSelectConsultation(c);
                              onOpenMobileDetail(c);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                onSelectConsultation(c);
                                onOpenMobileDetail(c);
                              }
                            }}
                            className={cn(
                              "group relative rounded-xl border bg-surface p-3.5 transition-all cursor-pointer",
                              isDom
                                ? "border-l-4 border-l-domicilio"
                                : "border-l-4 border-l-consultorio",
                              isSelected
                                ? "ring-2 ring-primary/25 border-border-strong"
                                : "border-border hover:border-border-strong",
                              isCancelled && "opacity-65",
                            )}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono-tabular text-xs font-semibold">
                                    {c.startTime} – {c.endTime}
                                  </span>
                                  <span
                                    className={cn(
                                      "truncate text-sm font-semibold",
                                      isCancelled && "line-through",
                                    )}
                                  >
                                    {c.patientName}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                  <ModalityBadge modality={c.modality} compact />
                                  {c.recurrenceId ? (
                                    <RecurrenceBadge compact />
                                  ) : null}
                                  <span>{CONSULTATION_TYPE_LABELS[c.type]}</span>
                                  <span>·</span>
                                  <span className="font-mono-tabular">
                                    {c.durationMinutes} min
                                  </span>
                                </div>

                                {c.statusNote ? (
                                  <p className="text-[11px] italic text-muted-foreground">
                                    Obs.: {c.statusNote}
                                  </p>
                                ) : null}
                              </div>

                              <StatusBadge status={c.status} />
                            </div>

                            {/* Ações rápidas em 1 toque */}
                            <div
                              className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {c.status === "agendada" ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyId === c.id}
                                    onClick={() =>
                                      void quickStatus(c, "realizada")
                                    }
                                    className="inline-flex h-6 items-center gap-1 rounded-md bg-ok-soft px-2 text-[11px] font-medium text-ok hover:opacity-85 cursor-pointer"
                                  >
                                    <CheckCircle2
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                    <span>Realizada</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onOpenReschedule(c)}
                                    className="inline-flex h-6 items-center gap-1 rounded-md border border-border bg-surface px-2 text-[11px] font-medium text-foreground hover:bg-surface-muted cursor-pointer"
                                  >
                                    <CalendarClock
                                      className="h-3 w-3"
                                      aria-hidden="true"
                                    />
                                    <span>Remarcar</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === c.id}
                                    onClick={() => void quickStatus(c, "falta")}
                                    className="inline-flex h-6 items-center rounded-md bg-danger-soft px-2 text-[11px] font-medium text-danger hover:opacity-85 cursor-pointer"
                                  >
                                    Falta
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busyId === c.id}
                                  onClick={() =>
                                    void quickStatus(c, "agendada")
                                  }
                                  className="inline-flex h-6 items-center gap-1 rounded-md border border-border bg-surface px-2 text-[11px] font-medium text-foreground hover:bg-surface-muted cursor-pointer"
                                >
                                  <RotateCcw
                                    className="h-3 w-3"
                                    aria-hidden="true"
                                  />
                                  <span>Agendada</span>
                                </button>
                              )}

                              {isDom && c.effectiveAddress ? (
                                <div className="ml-auto">
                                  <RouteShortcuts
                                    address={c.effectiveAddress}
                                    compact
                                  />
                                </div>
                              ) : null}
                            </div>
                          </div>
                        );
                      })}

                      {/* Chips clicáveis de intervalo livre */}
                      {shiftGaps.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {shiftGaps.map((gap) => (
                            <button
                              key={`${gap.startTime}-${gap.endTime}`}
                              type="button"
                              onClick={() =>
                                onOpenCreate(selectedDate, gap.startTime)
                              }
                              className="inline-flex items-center gap-1 rounded-full border border-dashed border-border-strong bg-surface-muted/50 px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary hover:bg-surface hover:text-foreground cursor-pointer"
                            >
                              <Plus className="h-3 w-3" aria-hidden="true" />
                              <span className="font-mono-tabular">
                                Livre {gap.startTime}–{gap.endTime}
                              </span>
                              <span className="opacity-75">
                                ({gap.durationMinutes} min)
                              </span>
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>

        {/* Painel de detalhes fixo no desktop (Master-Detail) */}
        <aside
          aria-label="Detalhes da Consulta selecionada"
          className="hidden lg:block sticky top-18 rounded-xl border border-border bg-surface p-5 shadow-xs"
        >
          {selectedConsultation ? (
            <ConsultationDetailPanel
              key={selectedConsultation.id}
              consultation={selectedConsultation}
              clinicalSummary={
                clinicalSummaries[selectedConsultation.patientId]
              }
              onUpdated={onConsultationUpdated}
              onReschedule={onOpenReschedule}
              onEdit={onOpenEdit}
            />
          ) : (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm font-medium text-muted-foreground">
                Nenhuma Consulta agendada neste dia.
              </p>
              <Button
                type="button"
                size="sm"
                onClick={() => onOpenCreate(selectedDate, "09:00")}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Agendar Consulta</span>
              </Button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
