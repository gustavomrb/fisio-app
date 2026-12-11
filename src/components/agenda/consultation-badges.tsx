import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  CloudSun,
  Home,
  Moon,
  Navigation,
  Repeat,
  Sun,
  XCircle,
} from "lucide-react";
import type {
  ConsultationModality,
  ConsultationType,
} from "@/lib/clinic-identity";
import { getGoogleMapsUrl, getWazeUrl } from "@/lib/maps";
import type { ScheduleShift } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import type {
  Consultation,
  ConsultationStatus,
} from "@/services/consultations";

export const SHIFT_ICONS: Record<ScheduleShift, typeof Sun> = {
  manha: Sun,
  tarde: CloudSun,
  noite: Moon,
};

export const CONSULTATION_TYPE_LABELS: Record<ConsultationType, string> = {
  avaliacao: "Avaliação",
  acompanhamento: "Acompanhamento",
};

export const CONSULTATION_MODALITY_LABELS: Record<
  ConsultationModality,
  string
> = {
  consultorio: "Consultório",
  domicilio: "Domicílio",
};

export const CONSULTATION_STATUS_LABELS: Record<ConsultationStatus, string> = {
  agendada: "Agendada",
  realizada: "Realizada",
  falta: "Falta",
  cancelada: "Cancelada",
};

export function ModalityBadge({
  modality,
  compact = false,
  className,
}: {
  modality: ConsultationModality;
  compact?: boolean;
  className?: string;
}) {
  const isDom = modality === "domicilio";
  const Icon = isDom ? Home : Building2;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md font-medium whitespace-nowrap",
        compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]",
        isDom
          ? "border border-domicilio-border bg-domicilio-soft text-domicilio"
          : "bg-consultorio-soft text-consultorio",
        className,
      )}
    >
      <Icon
        className={compact ? "h-2.5 w-2.5" : "h-3 w-3"}
        aria-hidden="true"
      />
      <span>{CONSULTATION_MODALITY_LABELS[modality]}</span>
    </span>
  );
}

export function StatusBadge({
  status,
  className,
}: {
  status: ConsultationStatus;
  className?: string;
}) {
  const config: Record<
    ConsultationStatus,
    { icon: typeof Clock; classes: string }
  > = {
    agendada: {
      icon: Clock,
      classes: "bg-surface-muted text-foreground border border-border",
    },
    realizada: {
      icon: CheckCircle2,
      classes: "bg-ok-soft text-ok",
    },
    falta: {
      icon: AlertCircle,
      classes: "bg-danger-soft text-danger border border-danger-border",
    },
    cancelada: {
      icon: XCircle,
      classes: "bg-surface-muted text-muted-foreground line-through",
    },
  };

  const { icon: Icon, classes } = config[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap",
        classes,
        className,
      )}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{CONSULTATION_STATUS_LABELS[status]}</span>
    </span>
  );
}

export function RecurrenceBadge({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <span
      title="Consulta pertencente a uma Recorrência semanal"
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-border bg-surface-muted/80 font-medium text-muted-foreground whitespace-nowrap",
        compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]",
        className,
      )}
    >
      <Repeat
        className={compact ? "h-2.5 w-2.5 shrink-0" : "h-3 w-3 shrink-0"}
        aria-hidden="true"
      />
      <span>Recorrente</span>
    </span>
  );
}

export function RouteShortcuts({
  address,
  compact = false,
}: {
  address: string;
  compact?: boolean;
}) {
  const linkClass = cn(
    "inline-flex items-center gap-1 rounded-md border border-domicilio-border bg-surface font-medium text-foreground transition-colors hover:bg-surface-muted whitespace-nowrap",
    compact ? "h-6 px-2 text-[10px]" : "h-7 px-2.5 text-[11px]",
  );

  return (
    <div className="inline-flex items-center gap-1.5">
      <a
        href={getGoogleMapsUrl(address)}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
        onClick={(e) => e.stopPropagation()}
      >
        <Navigation className="h-3 w-3 text-domicilio" aria-hidden="true" />
        <span>Maps</span>
      </a>
      <a
        href={getWazeUrl(address)}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
        onClick={(e) => e.stopPropagation()}
      >
        <Navigation className="h-3 w-3 text-domicilio" aria-hidden="true" />
        <span>Waze</span>
      </a>
    </div>
  );
}

export function MobileConsultationRow({
  consultation,
  onSelect,
}: {
  consultation: Consultation;
  onSelect: (consultation: Consultation) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(consultation)}
      className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-surface-muted/40 cursor-pointer"
    >
      <div className="min-w-0 space-y-0.5">
        <div className="flex items-center gap-2">
          <span className="font-mono-tabular text-xs font-semibold">
            {consultation.startTime}
          </span>
          <span
            className={cn(
              "truncate text-sm font-medium",
              consultation.status === "cancelada" &&
                "text-muted-foreground line-through",
            )}
          >
            {consultation.patientName}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <ModalityBadge modality={consultation.modality} compact />
          {consultation.recurrenceId ? <RecurrenceBadge compact /> : null}
        </div>
      </div>
      <StatusBadge status={consultation.status} />
    </button>
  );
}
