"use client";

import * as React from "react";
import { Clock } from "lucide-react";
import {
  maskTime24hInput,
  parseTime24hInput,
  TIME_24H_PATTERN,
} from "@/lib/schedule";
import { cn } from "@/lib/utils";

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 12 }, (_, i) =>
  String(i * 5).padStart(2, "0"),
);

interface TimePickerInputProps {
  id?: string;
  value: string; // HH:MM (24h)
  onChange: (time24h: string) => void;
  ariaLabel?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
  popoverAlign?: "left" | "right";
  popoverDirection?: "down" | "up";
}

export function TimePickerInput({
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
}: TimePickerInputProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [open, setOpen] = React.useState(false);
  const [draftText, setDraftText] = React.useState<string | null>(null);

  const validValue = TIME_24H_PATTERN.test(value) ? value : "";
  const [selectedHour, selectedMinute] = validValue
    ? validValue.split(":")
    : ["09", "00"];
  const displayText = draftText !== null ? draftText : validValue;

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

  function handleTextChange(e: React.ChangeEvent<HTMLInputElement>) {
    const masked = maskTime24hInput(e.target.value);
    setDraftText(masked);
    if (masked.length === 5) {
      const parsed = parseTime24hInput(masked);
      if (parsed) {
        onChange(parsed);
        setDraftText(null);
      }
    }
  }

  function handleBlur() {
    if (draftText === null) return;
    const parsed = parseTime24hInput(draftText);
    if (parsed) {
      onChange(parsed);
    }
    setDraftText(null);
  }

  function handleSelectHour(hour: string) {
    onChange(`${hour}:${selectedMinute}`);
    setDraftText(null);
  }

  function handleSelectMinute(minute: string) {
    onChange(`${selectedHour}:${minute}`);
    setDraftText(null);
    setOpen(false);
  }

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <div className="relative flex items-center">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="HH:MM"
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
          aria-label="Abrir seletor de horário"
          aria-expanded={open}
          onClick={() => {
            if (!disabled) setOpen((prev) => !prev);
          }}
          className="absolute right-1 flex h-7 w-7 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {open ? (
        <div
          role="dialog"
          aria-label="Selecionar horário (24h)"
          className={cn(
            "absolute z-50 w-44 rounded-xl border border-border bg-surface p-2.5 shadow-lg",
            popoverDirection === "up" ? "bottom-full mb-1.5" : "top-full mt-1.5",
            popoverAlign === "right" ? "right-0" : "left-0",
          )}
        >
          <div className="mb-1.5 grid grid-cols-2 gap-2 text-center text-[10px] font-semibold uppercase text-muted-foreground">
            <span>Hora</span>
            <span>Min</span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="max-h-48 space-y-0.5 overflow-y-auto pr-0.5">
              {HOURS.map((hour) => {
                const isSelected = hour === selectedHour;
                return (
                  <button
                    key={hour}
                    type="button"
                    onClick={() => handleSelectHour(hour)}
                    className={cn(
                      "flex h-7 w-full items-center justify-center rounded-md font-mono-tabular text-xs transition-colors cursor-pointer",
                      isSelected
                        ? "bg-primary font-semibold text-primary-foreground"
                        : "text-foreground hover:bg-surface-muted",
                    )}
                  >
                    {hour}h
                  </button>
                );
              })}
            </div>

            <div className="max-h-48 space-y-0.5 overflow-y-auto pr-0.5">
              {MINUTES.map((minute) => {
                const isSelected = minute === selectedMinute;
                return (
                  <button
                    key={minute}
                    type="button"
                    onClick={() => handleSelectMinute(minute)}
                    className={cn(
                      "flex h-7 w-full items-center justify-center rounded-md font-mono-tabular text-xs transition-colors cursor-pointer",
                      isSelected
                        ? "bg-primary font-semibold text-primary-foreground"
                        : "text-foreground hover:bg-surface-muted",
                    )}
                  >
                    :{minute}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
