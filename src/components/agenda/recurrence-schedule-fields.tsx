"use client";

import * as React from "react";
import { AlertTriangle, CalendarRange, CheckCircle2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TimePickerInput } from "@/components/ui/time-picker-input";
import { formatDayPartsPtBr, formatIsoDatePtBr } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import type {
  RecurrenceEndType,
  RecurrencePreviewResult,
} from "@/services/recurrences";
import {
  CONSULTATION_STATUS_LABELS,
  CONSULTATION_TYPE_LABELS,
} from "./consultation-badges";

export interface WeekdayRuleDraft {
  weekday: number;
  startTime: string;
  durationMinutes: string;
}

const WEEKDAYS: readonly { index: number; short: string; long: string }[] = [
  { index: 0, short: "Seg", long: "Segunda-feira" },
  { index: 1, short: "Ter", long: "Terça-feira" },
  { index: 2, short: "Qua", long: "Quarta-feira" },
  { index: 3, short: "Qui", long: "Quinta-feira" },
  { index: 4, short: "Sex", long: "Sexta-feira" },
  { index: 5, short: "Sáb", long: "Sábado" },
  { index: 6, short: "Dom", long: "Domingo" },
];

interface RecurrenceScheduleFieldsProps {
  startDate: string;
  onStartDateChange: (date: string) => void;
  endType: RecurrenceEndType;
  onEndTypeChange: (endType: RecurrenceEndType) => void;
  occurrenceCount: string;
  onOccurrenceCountChange: (value: string) => void;
  endDate: string;
  onEndDateChange: (date: string) => void;
  weekdayRules: WeekdayRuleDraft[];
  onToggleWeekday: (weekday: number) => void;
  onUpdateRule: (
    weekday: number,
    patch: { startTime?: string; durationMinutes?: string },
  ) => void;
  preview: RecurrencePreviewResult | null;
  loadingPreview: boolean;
  onRequestPreview: () => void;
}

export function RecurrenceScheduleFields({
  startDate,
  onStartDateChange,
  endType,
  onEndTypeChange,
  occurrenceCount,
  onOccurrenceCountChange,
  endDate,
  onEndDateChange,
  weekdayRules,
  onToggleWeekday,
  onUpdateRule,
  preview,
  loadingPreview,
  onRequestPreview,
}: RecurrenceScheduleFieldsProps) {
  const selectedSet = React.useMemo(
    () => new Set(weekdayRules.map((r) => r.weekday)),
    [weekdayRules],
  );
  const sortedRules = React.useMemo(
    () => [...weekdayRules].sort((a, b) => a.weekday - b.weekday),
    [weekdayRules],
  );

  return (
    <div className="space-y-4">
      {/* Dias da semana */}
      <div className="space-y-1.5">
        <Label>Dias da semana</Label>
        <div className="grid grid-cols-7 gap-1">
          {WEEKDAYS.map((day) => {
            const active = selectedSet.has(day.index);
            return (
              <button
                key={day.index}
                type="button"
                aria-pressed={active}
                title={day.long}
                onClick={() => onToggleWeekday(day.index)}
                className={cn(
                  "h-9 rounded-md border text-xs font-medium transition-colors cursor-pointer",
                  active
                    ? "border-primary bg-primary text-primary-foreground shadow-xs"
                    : "border-border bg-surface text-muted-foreground hover:bg-surface-muted hover:text-foreground",
                )}
              >
                {day.short}
              </button>
            );
          })}
        </div>
      </div>

      {/* Horário e duração por dia selecionado */}
      {sortedRules.length > 0 ? (
        <div className="space-y-2 rounded-lg border border-border bg-surface-muted/40 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-foreground">
              Horário e duração por dia
            </p>
            <p className="text-[11px] text-muted-foreground">
              Personalize cada dia se necessário
            </p>
          </div>
          <div className="space-y-2">
            {sortedRules.map((rule) => {
              const label =
                WEEKDAYS.find((d) => d.index === rule.weekday)?.long ?? "";
              return (
                <div
                  key={rule.weekday}
                  className="grid grid-cols-1 gap-2 rounded-md border border-border/80 bg-surface p-2 sm:grid-cols-[1fr_7.5rem_6rem] sm:items-center"
                >
                  <span className="text-xs font-medium text-foreground">
                    {label}
                  </span>
                  <div className="space-y-0.5">
                    <span className="block text-[10px] text-muted-foreground sm:hidden">
                      Horário
                    </span>
                    <TimePickerInput
                      ariaLabel={`Horário de ${label}`}
                      popoverDirection="up"
                      value={rule.startTime}
                      onChange={(nextTime) =>
                        onUpdateRule(rule.weekday, { startTime: nextTime })
                      }
                      inputClassName="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-0.5">
                    <span className="block text-[10px] text-muted-foreground sm:hidden">
                      Duração (min)
                    </span>
                    <div className="relative">
                      <Input
                        type="number"
                        aria-label={`Duração em minutos de ${label}`}
                        min={5}
                        max={480}
                        required
                        value={rule.durationMinutes}
                        onChange={(e) =>
                          onUpdateRule(rule.weekday, {
                            durationMinutes: e.target.value,
                          })
                        }
                        className="h-8 pr-9 text-xs font-mono-tabular"
                      />
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">
                        min
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="rounded-md border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger">
          Selecione ao menos um dia da semana para a Recorrência.
        </p>
      )}

      {/* Início e encerramento */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="recorrencia-inicio">Data de início</Label>
          <DatePickerInput
            id="recorrencia-inicio"
            required
            popoverDirection="up"
            value={startDate}
            onChange={onStartDateChange}
          />
        </div>

        <div className="space-y-1.5">
          <Label>Encerramento</Label>
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface-muted p-1">
            <button
              type="button"
              onClick={() => onEndTypeChange("count")}
              className={cn(
                "rounded-md px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                endType === "count"
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Quantidade
            </button>
            <button
              type="button"
              onClick={() => onEndTypeChange("until")}
              className={cn(
                "rounded-md px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                endType === "until"
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Data final
            </button>
          </div>
        </div>
      </div>

      {endType === "count" ? (
        <div className="space-y-1.5">
          <Label htmlFor="recorrencia-quantidade">
            Quantidade de Consultas
          </Label>
          <Input
            id="recorrencia-quantidade"
            type="number"
            min={1}
            max={120}
            required
            value={occurrenceCount}
            onChange={(e) => onOccurrenceCountChange(e.target.value)}
          />
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor="recorrencia-data-final">Data final</Label>
          <DatePickerInput
            id="recorrencia-data-final"
            required
            popoverDirection="up"
            value={endDate}
            onChange={onEndDateChange}
          />
        </div>
      )}

      {/* Prévia das datas e conflitos */}
      {preview ? (
        <div className="space-y-2.5 rounded-lg border border-border bg-surface-muted/40 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Prévia ({preview.totalOccurrences}{" "}
                {preview.totalOccurrences === 1 ? "Consulta" : "Consultas"})
              </span>
            </div>

            <div className="flex items-center gap-2">
              {preview.conflictOccurrenceCount === 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-ok-soft px-2 py-0.5 text-[11px] font-medium text-ok">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  <span>Sem conflitos</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-danger-border bg-danger-soft px-2 py-0.5 text-[11px] font-medium text-danger">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  <span>
                    {preview.conflictOccurrenceCount}{" "}
                    {preview.conflictOccurrenceCount === 1
                      ? "data com conflito"
                      : "datas com conflito"}
                  </span>
                </span>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loadingPreview}
                onClick={onRequestPreview}
                className="h-6 px-2 text-[11px]"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>Atualizar</span>
              </Button>
            </div>
          </div>

          {preview.occurrences.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Nenhuma data é gerada nesse intervalo para os dias selecionados.
            </p>
          ) : (
            <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
              {preview.occurrences.map((occ, idx) => {
                const dayParts = formatDayPartsPtBr(occ.scheduledDate);
                const hasConflict = occ.conflicts.length > 0;
                return (
                  <li
                    key={`${occ.scheduledDate}-${occ.startTime}-${idx}`}
                    className={cn(
                      "rounded-md border px-2.5 py-2 text-xs",
                      hasConflict
                        ? "border-danger-border bg-danger-soft/70"
                        : "border-border bg-surface",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular text-[11px] text-muted-foreground">
                          #{idx + 1}
                        </span>
                        <span className="font-mono-tabular font-medium text-foreground">
                          {formatIsoDatePtBr(occ.scheduledDate)}
                        </span>
                        <span className="text-muted-foreground">
                          {dayParts.weekdayShort}
                        </span>
                      </div>
                      <span className="font-mono-tabular text-muted-foreground">
                        {occ.startTime}–{occ.endTime} ({occ.durationMinutes} min)
                      </span>
                    </div>

                    {hasConflict ? (
                      <ul className="mt-1.5 space-y-1 border-t border-danger-border/50 pt-1.5 text-[11px] text-danger">
                        {occ.conflicts.map((conflict) => (
                          <li
                            key={conflict.id}
                            className="flex flex-wrap items-center justify-between gap-1"
                          >
                            <span className="font-medium">
                              Conflito: {conflict.patientName}
                            </span>
                            <span className="font-mono-tabular">
                              {conflict.startTime}–{conflict.endTime} ·{" "}
                              {CONSULTATION_TYPE_LABELS[conflict.type]} (
                              {CONSULTATION_STATUS_LABELS[conflict.status]})
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
