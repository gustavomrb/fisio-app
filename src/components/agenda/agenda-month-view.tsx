"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { formatDayPartsPtBr, getMonthGridDates } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import type { Consultation } from "@/services/consultations";
import { ModalityBadge, StatusBadge } from "./consultation-badges";

interface AgendaMonthViewProps {
  selectedDate: string;
  todayIso: string;
  consultations: Consultation[];
  onSelectDate: (date: string) => void;
  onSelectDayToDayView: (date: string) => void;
  onSelectConsultation: (consultation: Consultation) => void;
  onOpenCreate: (date: string, startTime: string) => void;
}

const WEEKDAY_HEADERS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

export function AgendaMonthView({
  selectedDate,
  todayIso,
  consultations,
  onSelectDate,
  onSelectDayToDayView,
  onSelectConsultation,
  onOpenCreate,
}: AgendaMonthViewProps) {
  const gridDates = React.useMemo(
    () => getMonthGridDates(selectedDate),
    [selectedDate],
  );

  const byDate = React.useMemo(() => {
    const map = new Map<string, Consultation[]>();
    for (const c of consultations) {
      const existing = map.get(c.scheduledDate) ?? [];
      existing.push(c);
      map.set(c.scheduledDate, existing);
    }
    return map;
  }, [consultations]);

  const selectedDayItems = byDate.get(selectedDate) ?? [];
  const selectedDayParts = formatDayPartsPtBr(selectedDate);

  return (
    <div>
      {/* Desktop: Grid completo do mês */}
      <div className="hidden md:block overflow-hidden rounded-xl border border-border bg-surface shadow-xs">
        <div className="grid grid-cols-7 border-b border-border bg-surface-muted/70">
          {WEEKDAY_HEADERS.map((label) => (
            <div
              key={label}
              className="px-2.5 py-2 text-center text-[11px] font-semibold uppercase text-muted-foreground"
            >
              {label}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {gridDates.map(({ date, inCurrentMonth }) => {
            const items = byDate.get(date) ?? [];
            const dayNum = Number(date.slice(8, 10));
            const isToday = date === todayIso;
            const isSelected = date === selectedDate;
            const visible = items.slice(0, 3);
            const overflow = items.length - visible.length;

            return (
              <div
                key={date}
                className={cn(
                  "group flex min-h-[108px] flex-col gap-1 border-b border-r border-border p-1.5 last:border-r-0",
                  !inCurrentMonth && "bg-surface-muted/35 text-muted-foreground",
                  isToday && "bg-consultorio-soft/25",
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => onSelectDayToDayView(date)}
                    className={cn(
                      "inline-flex h-6 w-6 items-center justify-center rounded-full font-mono-tabular text-xs font-semibold transition-colors cursor-pointer",
                      isToday
                        ? "bg-primary text-primary-foreground"
                        : isSelected
                          ? "bg-surface-muted text-foreground ring-1 ring-border-strong"
                          : "hover:bg-surface-muted",
                    )}
                  >
                    {dayNum}
                  </button>

                  <button
                    type="button"
                    aria-label={`Agendar em ${date}`}
                    onClick={() => onOpenCreate(date, "09:00")}
                    className="flex h-5 w-5 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-surface-muted hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>

                <div className="space-y-1">
                  {visible.map((c) => {
                    const isDom = c.modality === "domicilio";
                    const isCancelled = c.status === "cancelada";
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onSelectConsultation(c)}
                        className={cn(
                          "block w-full truncate rounded px-1.5 py-0.5 text-left text-[10px] font-medium transition-opacity hover:opacity-85 cursor-pointer",
                          isCancelled
                            ? "bg-surface-muted text-muted-foreground line-through"
                            : isDom
                              ? "border border-domicilio-border bg-domicilio-soft text-domicilio"
                              : "bg-consultorio-soft text-consultorio",
                        )}
                      >
                        <span className="font-mono-tabular font-semibold">
                          {c.startTime}
                        </span>{" "}
                        {c.patientName}
                      </button>
                    );
                  })}
                  {overflow > 0 ? (
                    <button
                      type="button"
                      onClick={() => onSelectDayToDayView(date)}
                      className="block w-full text-left px-1 text-[10px] font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      +{overflow} mais
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Celular: Mini-calendário com indicadores de Modalidade + lista do dia selecionado */}
      <div className="space-y-4 md:hidden">
        <div className="rounded-xl border border-border bg-surface p-3">
          <div className="mb-1.5 grid grid-cols-7 text-center text-[10px] font-semibold uppercase text-muted-foreground">
            {WEEKDAY_HEADERS.map((label) => (
              <span key={label}>{label}</span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {gridDates.map(({ date, inCurrentMonth }) => {
              const items = byDate.get(date) ?? [];
              const dayNum = Number(date.slice(8, 10));
              const isToday = date === todayIso;
              const isSelected = date === selectedDate;
              const hasConsultorio = items.some(
                (c) => c.modality === "consultorio" && c.status !== "cancelada",
              );
              const hasDomicilio = items.some(
                (c) => c.modality === "domicilio" && c.status !== "cancelada",
              );

              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => onSelectDate(date)}
                  className={cn(
                    "flex h-11 flex-col items-center justify-center rounded-lg text-xs transition-colors cursor-pointer",
                    isSelected
                      ? "bg-primary text-primary-foreground"
                      : isToday
                        ? "bg-consultorio-soft text-consultorio font-semibold"
                        : inCurrentMonth
                          ? "text-foreground hover:bg-surface-muted"
                          : "text-muted-foreground/50",
                  )}
                >
                  <span className="font-mono-tabular font-medium">{dayNum}</span>
                  <span className="mt-0.5 flex h-1.5 items-center gap-0.5">
                    {hasConsultorio ? (
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          isSelected
                            ? "bg-primary-foreground"
                            : "bg-consultorio",
                        )}
                      />
                    ) : null}
                    {hasDomicilio ? (
                      <span
                        className={cn(
                          "h-1.5 w-1.5 rounded-full",
                          isSelected
                            ? "bg-primary-foreground/80"
                            : "bg-domicilio",
                        )}
                      />
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Lista do dia selecionado */}
        <section className="rounded-xl border border-border bg-surface overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-muted/50 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-semibold">
                {selectedDayParts.weekdayLong},{" "}
                {String(selectedDayParts.dayNumber).padStart(2, "0")}{" "}
                {selectedDayParts.monthShort}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {selectedDayItems.length}{" "}
                {selectedDayItems.length === 1 ? "Consulta" : "Consultas"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenCreate(selectedDate, "09:00")}
              className="inline-flex h-7 items-center gap-1 rounded-md bg-primary px-2.5 text-[11px] font-medium text-primary-foreground cursor-pointer"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
              <span>Agendar</span>
            </button>
          </div>

          {selectedDayItems.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-muted-foreground">
              Nenhuma Consulta nesta data.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {selectedDayItems.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectConsultation(c)}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-surface-muted/40 cursor-pointer"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-xs font-semibold">
                        {c.startTime}
                      </span>
                      <span
                        className={cn(
                          "truncate text-sm font-medium",
                          c.status === "cancelada" &&
                            "text-muted-foreground line-through",
                        )}
                      >
                        {c.patientName}
                      </span>
                    </div>
                    <ModalityBadge modality={c.modality} compact />
                  </div>
                  <StatusBadge status={c.status} />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
