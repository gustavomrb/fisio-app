export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_24H_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
export const NEW_CONSULTATION_EVENT = "fisio:new-consultation";
export const NEW_PACKAGE_EVENT = "fisio:new-package";

export type ScheduleShift = "manha" | "tarde" | "noite";

export const SCHEDULE_SHIFTS: readonly {
  key: ScheduleShift;
  label: string;
  rangeLabel: string;
  defaultStartTime: string;
}[] = [
  {
    key: "manha",
    label: "Manhã",
    rangeLabel: "07h – 12h",
    defaultStartTime: "09:00",
  },
  {
    key: "tarde",
    label: "Tarde",
    rangeLabel: "12h – 18h",
    defaultStartTime: "14:00",
  },
  {
    key: "noite",
    label: "Noite",
    rangeLabel: "18h – 21h",
    defaultStartTime: "18:30",
  },
];

const WEEKDAY_SHORT_PT = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const WEEKDAY_LONG_PT = [
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
  "Domingo",
];
const MONTH_SHORT_PT = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];
const MONTH_LONG_PT = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function parseIsoYearMonth(isoDate: string): {
  year: number;
  month: number;
} {
  const [year, month] = isoDate.split("-").map(Number);
  return { year, month };
}

export function parseTimeToMinutes(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

export function formatMinutesToTime(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function computeEndTime(
  startTime: string,
  durationMinutes: number,
): string {
  return formatMinutesToTime(parseTimeToMinutes(startTime) + durationMinutes);
}

export function isoDateToDayNumber(isoDate: string): number {
  const [year, month, day] = isoDate.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

export function dayNumberToIsoDate(dayNumber: number): string {
  const date = new Date(dayNumber * 86_400_000);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDays(isoDate: string, delta: number): string {
  return dayNumberToIsoDate(isoDateToDayNumber(isoDate) + delta);
}

export function addMonths(isoDate: string, delta: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const targetMonthIndex = month - 1 + delta;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(
    Date.UTC(targetYear, normalizedMonth + 1, 0),
  ).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);
  return `${targetYear}-${String(normalizedMonth + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

export function getTodayIsoDate(timeZone = "America/Sao_Paulo"): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/**
 * 0 = Segunda-feira ... 6 = Domingo
 */
export function getWeekdayIndexMondayFirst(isoDate: string): number {
  const [year, month, day] = isoDate.split("-").map(Number);
  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (utcDay + 6) % 7;
}

export function findNextMatchingWeekdayDate(
  fromIsoDate: string,
  weekdays: ReadonlyArray<number>,
): string {
  if (!isValidIsoDate(fromIsoDate) || weekdays.length === 0) {
    return fromIsoDate;
  }
  const allowed = new Set(weekdays);
  const startDay = isoDateToDayNumber(fromIsoDate);
  for (let offset = 0; offset < 7; offset++) {
    const candidate = dayNumberToIsoDate(startDay + offset);
    if (allowed.has(getWeekdayIndexMondayFirst(candidate))) {
      return candidate;
    }
  }
  return fromIsoDate;
}

export function getWeekDates(isoDate: string): string[] {
  const mondayOffset = -getWeekdayIndexMondayFirst(isoDate);
  const monday = addDays(isoDate, mondayOffset);
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

export function getMonthGridDates(
  isoDate: string,
): { date: string; inCurrentMonth: boolean }[] {
  const [year, month] = isoDate.split("-").map(Number);
  const firstOfMonth = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lastOfMonth = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

  const gridStart = addDays(
    firstOfMonth,
    -getWeekdayIndexMondayFirst(firstOfMonth),
  );
  const trailingDays = 6 - getWeekdayIndexMondayFirst(lastOfMonth);
  const gridEnd = addDays(lastOfMonth, trailingDays);

  const startNum = isoDateToDayNumber(gridStart);
  const endNum = isoDateToDayNumber(gridEnd);
  const monthPrefix = `${year}-${String(month).padStart(2, "0")}-`;

  const result: { date: string; inCurrentMonth: boolean }[] = [];
  for (let dayNum = startNum; dayNum <= endNum; dayNum++) {
    const date = dayNumberToIsoDate(dayNum);
    result.push({
      date,
      inCurrentMonth: date.startsWith(monthPrefix),
    });
  }
  return result;
}

export function getShiftForTime(startTime: string): ScheduleShift {
  const minutes = parseTimeToMinutes(startTime);
  if (minutes < 12 * 60) return "manha";
  if (minutes < 18 * 60) return "tarde";
  return "noite";
}

export function formatIsoDatePtBr(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  if (!year || !month || !day) return isoDate;
  return `${day}/${month}/${year}`;
}

export function maskPtBrDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`;
}

export function parsePtBrDateToIso(ptBrDate: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(ptBrDate.trim());
  if (!match) return null;
  const [, day, month, year] = match;
  const iso = `${year}-${month}-${day}`;
  return isValidIsoDate(iso) ? iso : null;
}

export function maskTime24hInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2, 4)}`;
}

export function parseTime24hInput(raw: string): string | null {
  const trimmed = raw.trim();
  const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function formatDayPartsPtBr(isoDate: string): {
  weekdayShort: string;
  weekdayLong: string;
  dayNumber: number;
  monthShort: string;
  monthLong: string;
  year: number;
} {
  const [year, month, day] = isoDate.split("-").map(Number);
  const weekdayIdx = getWeekdayIndexMondayFirst(isoDate);
  return {
    weekdayShort: WEEKDAY_SHORT_PT[weekdayIdx] ?? "",
    weekdayLong: WEEKDAY_LONG_PT[weekdayIdx] ?? "",
    dayNumber: day,
    monthShort: MONTH_SHORT_PT[month - 1] ?? "",
    monthLong: MONTH_LONG_PT[month - 1] ?? "",
    year,
  };
}

export interface FreeGap {
  startTime: string;
  endTime: string;
  durationMinutes: number;
  shift: ScheduleShift;
}

export function computeFreeGaps(
  consultations: ReadonlyArray<{
    startTime: string;
    durationMinutes: number;
    status: string;
  }>,
  scheduleStartHour: number,
  scheduleEndHour: number,
  minGapMinutes = 20,
): FreeGap[] {
  const windowStart = scheduleStartHour * 60;
  const windowEnd = scheduleEndHour * 60;

  const busy = consultations
    .filter((c) => c.status === "agendada" || c.status === "realizada")
    .map((c) => {
      const start = parseTimeToMinutes(c.startTime);
      const end = start + c.durationMinutes;
      return { start, end };
    })
    .filter((interval) => interval.end > windowStart && interval.start < windowEnd)
    .sort((a, b) => a.start - b.start);

  const merged: { start: number; end: number }[] = [];
  for (const interval of busy) {
    const clampedStart = Math.max(interval.start, windowStart);
    const clampedEnd = Math.min(interval.end, windowEnd);
    const last = merged[merged.length - 1];
    if (!last || clampedStart > last.end) {
      merged.push({ start: clampedStart, end: clampedEnd });
    } else if (clampedEnd > last.end) {
      last.end = clampedEnd;
    }
  }

  const rawGaps: { start: number; end: number }[] = [];
  let cursor = windowStart;
  for (const block of merged) {
    if (block.start - cursor >= minGapMinutes) {
      rawGaps.push({ start: cursor, end: block.start });
    }
    cursor = Math.max(cursor, block.end);
  }
  if (windowEnd - cursor >= minGapMinutes) {
    rawGaps.push({ start: cursor, end: windowEnd });
  }

  // Split gaps across shift boundaries (12:00 and 18:00) so each shift shows its own free chips
  const boundaries = [12 * 60, 18 * 60];
  const splitGaps: FreeGap[] = [];
  for (const gap of rawGaps) {
    let segStart = gap.start;
    for (const boundary of boundaries) {
      if (boundary > segStart && boundary < gap.end) {
        if (boundary - segStart >= minGapMinutes) {
          const startStr = formatMinutesToTime(segStart);
          splitGaps.push({
            startTime: startStr,
            endTime: formatMinutesToTime(boundary),
            durationMinutes: boundary - segStart,
            shift: getShiftForTime(startStr),
          });
        }
        segStart = boundary;
      }
    }
    if (gap.end - segStart >= minGapMinutes) {
      const startStr = formatMinutesToTime(segStart);
      splitGaps.push({
        startTime: startStr,
        endTime: formatMinutesToTime(gap.end),
        durationMinutes: gap.end - segStart,
        shift: getShiftForTime(startStr),
      });
    }
  }

  return splitGaps;
}
