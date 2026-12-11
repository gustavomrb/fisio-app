"use client";

import * as React from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import {
  addMonths,
  formatDayPartsPtBr,
  formatIsoDatePtBr,
  getMonthGridDates,
  getTodayIsoDate,
  isValidIsoDate,
  maskPtBrDateInput,
  parsePtBrDateToIso,
} from "@/lib/schedule";
import { cn } from "@/lib/utils";

const WEEKDAY_HEADERS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

interface DatePickerInputProps {
  id?: string;
  value: string; // YYYY-MM-DD
  onChange: (isoDate: string) => void;
  ariaLabel?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
  popoverAlign?: "left" | "right";
  popoverDirection?: "down" | "up";
}

export function DatePickerInput({
  id,
  value,
  onChange,
  ariaLabel,
  required,
  disabled,
  className,
  inputClassName,
  popoverAlign = "left",
  popoverDirection = "down",
}: DatePickerInputProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [open, setOpen] = React.useState(false);
  const [draftText, setDraftText] = React.useState<string | null>(null);
  const [viewMonthDate, setViewMonthDate] = React.useState(() =>
    isValidIsoDate(value) ? value : getTodayIsoDate(),
  );

  const displayText =
    draftText !== null
      ? draftText
      : isValidIsoDate(value)
        ? formatIsoDatePtBr(value)
        : "";

  const todayIso = React.useMemo(() => getTodayIsoDate(), []);
  const monthGrid = React.useMemo(
    () => getMonthGridDates(viewMonthDate),
    [viewMonthDate],
  );
  const monthParts = React.useMemo(
    () => formatDayPartsPtBr(viewMonthDate),
    [viewMonthDate],
  );

  React.useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function handleTogglePopover() {
    if (disabled) return;
    if (!open) {
      setViewMonthDate(isValidIsoDate(value) ? value : todayIso);
    }
    setOpen((prev) => !prev);
  }

  function handleTextChange(e: React.ChangeEvent<HTMLInputElement>) {
    const masked = maskPtBrDateInput(e.target.value);
    setDraftText(masked);
    if (masked.length === 10) {
      const parsed = parsePtBrDateToIso(masked);
      if (parsed) {
        onChange(parsed);
        setViewMonthDate(parsed);
        setDraftText(null);
      }
    }
  }

  function handleBlur() {
    if (draftText === null) return;
    const parsed = parsePtBrDateToIso(draftText);
    if (parsed) {
      onChange(parsed);
      setViewMonthDate(parsed);
    }
    setDraftText(null);
  }

  function handleSelectDate(isoDate: string) {
    onChange(isoDate);
    setViewMonthDate(isoDate);
    setDraftText(null);
    setOpen(false);
  }

  const capitalizedMonth =
    monthParts.monthLong.charAt(0).toUpperCase() +
    monthParts.monthLong.slice(1);

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="DD/MM/AAAA"
          aria-label={ariaLabel}
          required={required}
          disabled={disabled}
          value={displayText}
          onChange={handleTextChange}
          onBlur={handleBlur}
          className={cn(
            "flex h-9 w-full rounded-md border border-border bg-surface pl-3 pr-8 font-mono-tabular text-sm text-foreground placeholder:text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-50",
            inputClassName,
          )}
        />
        <button
          type="button"
          disabled={disabled}
          aria-label="Abrir calendário"
          aria-expanded={open}
          onClick={handleTogglePopover}
          className="absolute right-1 flex h-7 w-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
        >
          <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {open ? (
        <div
          role="dialog"
          aria-label="Selecionar data no calendário"
          className={cn(
            "absolute z-50 w-64 rounded-xl border border-border bg-surface p-3 shadow-lg",
            popoverDirection === "up" ? "bottom-full mb-1.5" : "top-full mt-1.5",
            popoverAlign === "right" ? "right-0" : "left-0",
          )}
        >
          <div className="mb-2 flex items-center justify-between gap-1">
            <button
              type="button"
              aria-label="Mês anterior"
              onClick={() => setViewMonthDate((prev) => addMonths(prev, -1))}
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="text-xs font-semibold">
              {capitalizedMonth} {monthParts.year}
            </span>
            <button
              type="button"
              aria-label="Próximo mês"
              onClick={() => setViewMonthDate((prev) => addMonths(prev, 1))}
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-semibold uppercase text-muted-foreground">
            {WEEKDAY_HEADERS.map((label) => (
              <span key={label}>{label}</span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5">
            {monthGrid.map(({ date, inCurrentMonth }) => {
              const dayNum = Number(date.slice(8, 10));
              const isSelected = date === value;
              const isToday = date === todayIso;
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => handleSelectDate(date)}
                  className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-md font-mono-tabular text-xs transition-colors cursor-pointer",
                    isSelected
                      ? "bg-primary font-semibold text-primary-foreground"
                      : isToday
                        ? "bg-consultorio-soft font-semibold text-consultorio hover:opacity-85"
                        : inCurrentMonth
                          ? "text-foreground hover:bg-surface-muted"
                          : "text-muted-foreground/45 hover:bg-surface-muted/50",
                  )}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex justify-end border-t border-border pt-2">
            <button
              type="button"
              onClick={() => handleSelectDate(todayIso)}
              className="rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-surface-muted hover:text-foreground cursor-pointer"
            >
              Ir para hoje
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
