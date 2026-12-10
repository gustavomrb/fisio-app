"use client";

import * as React from "react";
import { Building2, CloudSun, Home, Moon, Plus, Sun } from "lucide-react";
import {
  formatDayPartsPtBr,
  getShiftForTime,
  getWeekDates,
  SCHEDULE_SHIFTS,
  type ScheduleShift,
} from "@/lib/schedule";
import { cn } from "@/lib/utils";
import type { Consultation } from "@/services/consultations";
import { ModalityBadge, StatusBadge } from "./consultation-badges";

interface AgendaWeekViewProps {
  selectedDate: string;
  todayIso: string;
  consultations: Consultation[];
  onSelectDayToDayView: (date: string) => void;
  onSelectConsultation: (consultation: Consultation) => void;
  onOpenCreate: (date: string, startTime: string) => void;
}

const SHIFT_ICONS: Record<ScheduleShift, typeof Sun> = {
  manha: Sun,
  tarde: CloudSun,
  noite: Moon,
};

export function AgendaWeekView({
  selectedDate,
  todayIso,
  consultations,
  onSelectDayToDayView,
  onSelectConsultation,
  onOpenCreate,
}: AgendaWeekViewProps) {
  const weekDates = React.useMemo(
    () => getWeekDates(selectedDate),
    [selectedDate],
  );

  const byDate = React.useMemo(() => {
    const map = new Map<string, Consultation[]>();
    for (const date of weekDates) map.set(date, []);
    for (const c of consultations) {
      const list = map.get(c.scheduledDate);
      if (list) list.push(c);
    }
    return map;
  }, [weekDates, consultations]);

  return (
    <div>
      {/* Desktop: Matriz por turno (Manhã / Tarde / Noite × Seg–Dom) */}
      <div className="hidden md:block overflow-x-auto rounded-xl border border-border bg-surface shadow-xs">
        <div className="min-w-[760px]">
          <div className="grid grid-cols-[108px_repeat(7,1fr)] border-b border-border bg-surface-muted/70">
            <div className="p-3 text-xs font-semibold text-muted-foreground">
              Turno
            </div>
            {weekDates.map((isoDate) => {
              const parts = formatDayPartsPtBr(isoDate);
              const isToday = isoDate === todayIso;
              const isSelected = isoDate === selectedDate;
              return (
                <button
                  key={isoDate}
                  type="button"
                  onClick={() => onSelectDayToDayView(isoDate)}
                  className={cn(
                    "border-l border-border p-2.5 text-center transition-colors hover:bg-surface-muted cursor-pointer",
                    isToday && "bg-consultorio-soft/50",
                  )}
                >
                  <div className="text-[10px] font-semibold uppercase text-muted-foreground">
                    {parts.weekdayShort}
                  </div>
                  <div
                    className={cn(
                      "font-mono-tabular text-sm font-semibold",
                      isToday
                        ? "text-consultorio"
                        : isSelected
                          ? "text-foreground underline underline-offset-4"
                          : "text-foreground",
                    )}
                  >
                    {String(parts.dayNumber).padStart(2, "0")}/
                    {parts.monthShort}
                  </div>
                </button>
              );
            })}
          </div>

          {SCHEDULE_SHIFTS.map((shift) => {
            const ShiftIcon = SHIFT_ICONS[shift.key];
            return (
              <div
                key={shift.key}
                className="grid grid-cols-[108px_repeat(7,1fr)] border-b border-border last:border-b-0"
              >
                <div className="border-r border-border bg-surface-muted/40 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold">
                    <ShiftIcon
                      className="h-3.5 w-3.5 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span>{shift.label}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-muted-foreground">
                    {shift.rangeLabel}
                  </div>
                </div>

                {weekDates.map((isoDate) => {
                  const items = (byDate.get(isoDate) ?? []).filter(
                    (c) => getShiftForTime(c.startTime) === shift.key,
                  );
                  const isToday = isoDate === todayIso;

                  return (
                    <div
                      key={isoDate}
                      className={cn(
                        "flex min-h-[112px] flex-col gap-1.5 border-l border-border p-1.5",
                        isToday && "bg-consultorio-soft/20",
                      )}
                    >
                      {items.map((c) => {
                        const isDom = c.modality === "domicilio";
                        const isCancelled = c.status === "cancelada";
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => onSelectConsultation(c)}
                            className={cn(
                              "w-full rounded-md border px-2 py-1.5 text-left text-[11px] transition-colors cursor-pointer",
                              isCancelled
                                ? "border-border bg-surface-muted/60 text-muted-foreground line-through"
                                : isDom
                                  ? "border-domicilio-border bg-domicilio-soft text-domicilio hover:opacity-90"
                                  : "border-consultorio/25 bg-consultorio-soft text-consultorio hover:opacity-90",
                            )}
                          >
                            <div className="flex items-center justify-between gap-1 font-mono-tabular font-semibold">
                              <span>{c.startTime}</span>
                              {isDom ? (
                                <Home className="h-3 w-3 shrink-0" aria-hidden="true" />
                              ) : (
                                <Building2
                                  className="h-3 w-3 shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                            <div className="truncate font-medium text-foreground">
                              {c.patientName}
                            </div>
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() =>
                          onOpenCreate(isoDate, shift.defaultStartTime)
                        }
                        className="mt-auto inline-flex items-center justify-center gap-0.5 rounded py-1 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground cursor-pointer"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>Agendar</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Celular: Lista vertical agrupada por dia */}
      <div className="space-y-2.5 md:hidden">
        {weekDates.map((isoDate) => {
          const parts = formatDayPartsPtBr(isoDate);
          const dayItems = byDate.get(isoDate) ?? [];
          const isToday = isoDate === todayIso;
          const clinicCount = dayItems.filter(
            (c) => c.modality === "consultorio" && c.status !== "cancelada",
          ).length;
          const homeCount = dayItems.filter(
            (c) => c.modality === "domicilio" && c.status !== "cancelada",
          ).length;

          if (dayItems.length === 0) {
            return (
              <div
                key={isoDate}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3.5 py-2.5",
                  isToday && "border-consultorio/40 bg-consultorio-soft/30",
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelectDayToDayView(isoDate)}
                  className="text-left cursor-pointer"
                >
                  <span className="text-xs font-semibold">
                    {parts.weekdayShort}, {String(parts.dayNumber).padStart(2, "0")}/
                    {parts.monthShort}
                  </span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    Dia livre
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenCreate(isoDate, "09:00")}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-surface-muted/60 px-2.5 text-[11px] font-medium text-foreground hover:bg-surface-muted cursor-pointer"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  <span>Agendar</span>
                </button>
              </div>
            );
          }

          return (
            <section
              key={isoDate}
              className="overflow-hidden rounded-xl border border-border bg-surface"
            >
              <div
                className={cn(
                  "flex items-center justify-between gap-2 border-b border-border px-3.5 py-2.5",
                  isToday ? "bg-consultorio-soft/50" : "bg-surface-muted/50",
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelectDayToDayView(isoDate)}
                  className="text-left cursor-pointer"
                >
                  <p className="text-xs font-semibold">
                    {parts.weekdayLong},{" "}
                    {String(parts.dayNumber).padStart(2, "0")} {parts.monthShort}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {clinicCount} Consultório · {homeCount} Domicílio
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenCreate(isoDate, "09:00")}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-surface px-2 text-[11px] font-medium hover:bg-surface-muted cursor-pointer"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  <span>Agendar</span>
                </button>
              </div>

              <div className="divide-y divide-border">
                {dayItems.map((c) => (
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
            </section>
          );
        })}
      </div>
    </div>
  );
}
