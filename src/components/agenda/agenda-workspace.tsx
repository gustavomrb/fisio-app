"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  addDays,
  addMonths,
  formatDayPartsPtBr,
  getWeekDates,
} from "@/lib/schedule";
import { cn } from "@/lib/utils";
import type { Consultation } from "@/services/consultations";
import { AgendaDayView } from "./agenda-day-view";
import { AgendaMonthView } from "./agenda-month-view";
import { AgendaWeekView } from "./agenda-week-view";
import { ConsultationDetailPanel } from "./consultation-detail-panel";
import {
  ConsultationFormModal,
  type AgendaClinicDefaults,
  type AgendaPatientOption,
  type ConsultationModalState,
} from "./consultation-form-modal";

export type AgendaViewMode = "day" | "week" | "month";
export type AgendaModalityFilter = "todas" | "consultorio" | "domicilio";

interface AgendaWorkspaceProps {
  view: AgendaViewMode;
  selectedDate: string;
  todayIso: string;
  modalityFilter: AgendaModalityFilter;
  consultations: Consultation[];
  allDayDomicilios: Consultation[];
  patients: AgendaPatientOption[];
  clinicDefaults: AgendaClinicDefaults;
  initialOpenCreate?: boolean;
  initialPatientId?: string;
}

const VIEW_OPTIONS: readonly { id: AgendaViewMode; label: string }[] = [
  { id: "day", label: "Dia" },
  { id: "week", label: "Semana" },
  { id: "month", label: "Mês" },
];

const MODALITY_OPTIONS: readonly { id: AgendaModalityFilter; label: string }[] =
  [
    { id: "todas", label: "Todas" },
    { id: "consultorio", label: "Consultório" },
    { id: "domicilio", label: "Domicílio" },
  ];

function formatPeriodTitle(view: AgendaViewMode, selectedDate: string): string {
  const parts = formatDayPartsPtBr(selectedDate);
  if (view === "day") {
    return `${parts.weekdayLong}, ${String(parts.dayNumber).padStart(2, "0")} de ${parts.monthLong} de ${parts.year}`;
  }
  if (view === "week") {
    const week = getWeekDates(selectedDate);
    const start = formatDayPartsPtBr(week[0]);
    const end = formatDayPartsPtBr(week[6]);
    if (start.monthShort === end.monthShort) {
      return `${String(start.dayNumber).padStart(2, "0")} – ${String(end.dayNumber).padStart(2, "0")} de ${end.monthLong} de ${end.year}`;
    }
    return `${String(start.dayNumber).padStart(2, "0")} ${start.monthShort} – ${String(end.dayNumber).padStart(2, "0")} ${end.monthShort} ${end.year}`;
  }
  const capitalizedMonth =
    parts.monthLong.charAt(0).toUpperCase() + parts.monthLong.slice(1);
  return `${capitalizedMonth} de ${parts.year}`;
}

export function AgendaWorkspace({
  view,
  selectedDate,
  todayIso,
  modalityFilter,
  consultations,
  allDayDomicilios,
  patients,
  clinicDefaults,
  initialOpenCreate = false,
  initialPatientId,
}: AgendaWorkspaceProps) {
  const router = useRouter();
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [sheetConsultationId, setSheetConsultationId] = React.useState<
    string | null
  >(null);
  const [sheetMode, setSheetMode] = React.useState<"mobile-only" | "always">(
    "mobile-only",
  );
  const [modalState, setModalState] = React.useState<ConsultationModalState>(
    initialOpenCreate
      ? {
          open: true,
          mode: "create",
          initialDate: selectedDate,
          initialStartTime: "09:00",
          initialPatientId,
        }
      : { open: false },
  );

  const sheetConsultation = React.useMemo(
    () =>
      sheetConsultationId
        ? (consultations.find((c) => c.id === sheetConsultationId) ?? null)
        : null,
    [consultations, sheetConsultationId],
  );

  // Listen to contextual "+ Nova Consulta" button in AppShell header
  React.useEffect(() => {
    function handleOpenNew() {
      setModalState({
        open: true,
        mode: "create",
        initialDate: selectedDate,
        initialStartTime: "09:00",
      });
    }
    window.addEventListener("fisio:new-consultation", handleOpenNew);
    return () =>
      window.removeEventListener("fisio:new-consultation", handleOpenNew);
  }, [selectedDate]);

  React.useEffect(() => {
    if (!sheetConsultationId) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setSheetConsultationId(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sheetConsultationId]);

  function navigateTo(next: {
    view?: AgendaViewMode;
    date?: string;
    modality?: AgendaModalityFilter;
  }) {
    const params = new URLSearchParams();
    params.set("view", next.view ?? view);
    params.set("date", next.date ?? selectedDate);
    const mod = next.modality ?? modalityFilter;
    if (mod !== "todas") {
      params.set("modality", mod);
    }
    router.push(`/agenda?${params.toString()}`);
  }

  function stepPeriod(direction: -1 | 1) {
    if (view === "day") {
      navigateTo({ date: addDays(selectedDate, direction) });
    } else if (view === "week") {
      navigateTo({ date: addDays(selectedDate, direction * 7) });
    } else {
      navigateTo({ date: addMonths(selectedDate, direction) });
    }
  }

  function handleConsultationMutated(updated: Consultation) {
    setSelectedId(updated.id);
    router.refresh();
  }

  function openCreate(date: string, startTime: string) {
    setModalState({
      open: true,
      mode: "create",
      initialDate: date,
      initialStartTime: startTime,
    });
  }

  function openReschedule(consultation: Consultation) {
    setSheetConsultationId(null);
    setModalState({
      open: true,
      mode: "reschedule",
      consultation,
    });
  }

  function openEdit(consultation: Consultation) {
    setSheetConsultationId(null);
    setModalState({
      open: true,
      mode: "edit",
      consultation,
    });
  }

  return (
    <div className="space-y-4">
      {/* Cabeçalho e Barra de Controles */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight capitalize">
              {formatPeriodTitle(view, selectedDate)}
            </h2>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={() => openCreate(selectedDate, "09:00")}
            className="hidden sm:inline-flex"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Nova Consulta</span>
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-surface p-2.5">
          {/* Navegação de período: ‹ Hoje › + seletor de data */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center rounded-lg border border-border bg-surface-muted/50 p-0.5">
              <button
                type="button"
                aria-label="Período anterior"
                onClick={() => stepPeriod(-1)}
                className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface hover:text-foreground cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => navigateTo({ date: todayIso })}
                className="h-7 rounded-md px-2.5 text-xs font-medium text-foreground hover:bg-surface cursor-pointer"
              >
                Hoje
              </button>
              <button
                type="button"
                aria-label="Próximo período"
                onClick={() => stepPeriod(1)}
                className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface hover:text-foreground cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <input
              type="date"
              aria-label="Selecionar data"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) {
                  navigateTo({ date: e.target.value });
                }
              }}
              className="h-8 rounded-lg border border-border bg-surface px-2.5 font-mono-tabular text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filtro de Modalidade */}
            <div
              role="group"
              aria-label="Filtrar por Modalidade"
              className="inline-flex rounded-lg border border-border bg-surface-muted p-0.5"
            >
              {MODALITY_OPTIONS.map((opt) => {
                const active = modalityFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => navigateTo({ modality: opt.id })}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                      active
                        ? opt.id === "domicilio"
                          ? "bg-domicilio-soft text-domicilio shadow-xs"
                          : opt.id === "consultorio"
                            ? "bg-consultorio-soft text-consultorio shadow-xs"
                            : "bg-surface text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Alternador de Visão (Dia / Semana / Mês) */}
            <div
              role="group"
              aria-label="Alternar visão da agenda"
              className="inline-flex rounded-lg border border-border bg-surface-muted p-0.5"
            >
              {VIEW_OPTIONS.map((opt) => {
                const active = view === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => navigateTo({ view: opt.id })}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                      active
                        ? "bg-surface text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Conteúdo da visão ativa */}
      {view === "day" ? (
        <AgendaDayView
          selectedDate={selectedDate}
          todayIso={todayIso}
          consultations={consultations}
          allDayDomicilios={allDayDomicilios}
          scheduleStartHour={clinicDefaults.scheduleStartHour}
          scheduleEndHour={clinicDefaults.scheduleEndHour}
          selectedId={selectedId}
          onSelectDate={(date) => navigateTo({ date })}
          onSelectConsultation={(c) => setSelectedId(c.id)}
          onOpenMobileDetail={(c) => {
            setSheetMode("mobile-only");
            setSheetConsultationId(c.id);
          }}
          onOpenCreate={openCreate}
          onOpenReschedule={openReschedule}
          onOpenEdit={openEdit}
          onConsultationUpdated={handleConsultationMutated}
        />
      ) : null}

      {view === "week" ? (
        <AgendaWeekView
          selectedDate={selectedDate}
          todayIso={todayIso}
          consultations={consultations}
          onSelectDayToDayView={(date) => navigateTo({ view: "day", date })}
          onSelectConsultation={(c) => {
            setSheetMode("always");
            setSheetConsultationId(c.id);
          }}
          onOpenCreate={openCreate}
        />
      ) : null}

      {view === "month" ? (
        <AgendaMonthView
          selectedDate={selectedDate}
          todayIso={todayIso}
          consultations={consultations}
          onSelectDate={(date) => navigateTo({ date })}
          onSelectDayToDayView={(date) => navigateTo({ view: "day", date })}
          onSelectConsultation={(c) => {
            setSheetMode("always");
            setSheetConsultationId(c.id);
          }}
          onOpenCreate={openCreate}
        />
      ) : null}

      {/* Bottom Sheet (mobile) / Modal (Semana & Mês) de detalhes da Consulta */}
      {sheetConsultation ? (
        <div
          className={cn(
            "fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4",
            sheetMode === "mobile-only" && "lg:hidden",
          )}
          role="dialog"
          aria-modal="true"
          aria-label="Detalhes da Consulta"
          onClick={() => setSheetConsultationId(null)}
        >
          <div
            className="w-full max-h-[88dvh] overflow-y-auto rounded-t-2xl sm:rounded-xl border border-border bg-surface p-5 shadow-xl sm:max-w-md"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border-strong sm:hidden" />
            <ConsultationDetailPanel
              key={`${sheetConsultation.id}-${sheetConsultation.status}-${sheetConsultation.statusNote ?? ""}`}
              consultation={sheetConsultation}
              onUpdated={handleConsultationMutated}
              onReschedule={openReschedule}
              onEdit={openEdit}
              onClose={() => setSheetConsultationId(null)}
            />
          </div>
        </div>
      ) : null}

      {/* Modal de Criação / Edição / Remarcação */}
      <ConsultationFormModal
        modalState={modalState}
        patients={patients}
        clinicDefaults={clinicDefaults}
        onClose={() => setModalState({ open: false })}
        onSuccess={handleConsultationMutated}
      />
    </div>
  );
}
