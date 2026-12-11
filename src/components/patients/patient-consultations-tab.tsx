import Link from "next/link";
import { Calendar, ExternalLink, MapPin, Plus } from "lucide-react";
import {
  CONSULTATION_TYPE_LABELS,
  ModalityBadge,
  RecurrenceBadge,
  RouteShortcuts,
  StatusBadge,
} from "@/components/agenda/consultation-badges";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatDayPartsPtBr, formatIsoDatePtBr } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import type { PatientConsultationsResult } from "@/services/consultations";

interface PatientConsultationsTabProps {
  patientId: string;
  patientStatus: "ativo" | "inativo";
  history: PatientConsultationsResult;
}

export function PatientConsultationsTab({
  patientId,
  patientStatus,
  history,
}: PatientConsultationsTabProps) {
  const { consultations, counts } = history;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>
            <strong className="font-mono-tabular text-foreground">
              {counts.total}
            </strong>{" "}
            {counts.total === 1 ? "Consulta" : "Consultas"}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono-tabular text-foreground">
              {counts.agendada}
            </strong>{" "}
            agendadas
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono-tabular text-ok">
              {counts.realizada}
            </strong>{" "}
            realizadas
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono-tabular text-danger">
              {counts.falta}
            </strong>{" "}
            faltas
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono-tabular text-muted-foreground">
              {counts.cancelada}
            </strong>{" "}
            canceladas
          </span>
        </div>

        {patientStatus === "ativo" ? (
          <Link
            href={`/agenda?nova=1&pacienteId=${patientId}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Nova Consulta</span>
          </Link>
        ) : null}
      </div>

      {consultations.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Calendar
                className="h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <span>Nenhuma Consulta registrada</span>
            </CardTitle>
            <CardDescription>
              As Consultas agendadas, realizadas, faltas e canceladas deste
              Paciente aparecerão aqui em ordem cronológica.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {consultations.map((c) => {
            const parts = formatDayPartsPtBr(c.scheduledDate);
            const isDom = c.modality === "domicilio";
            const isCancelled = c.status === "cancelada";

            return (
              <Card
                key={c.id}
                className={cn(
                  "overflow-hidden border-l-4",
                  isDom
                    ? "border-l-domicilio"
                    : "border-l-consultorio",
                  isCancelled && "opacity-75",
                )}
              >
                <CardContent className="p-4 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular text-sm font-semibold">
                          {formatIsoDatePtBr(c.scheduledDate)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {parts.weekdayShort} ·{" "}
                          <span className="font-mono-tabular">
                            {c.startTime}–{c.endTime}
                          </span>{" "}
                          ({c.durationMinutes} min)
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <ModalityBadge modality={c.modality} compact />
                        {c.recurrenceId ? <RecurrenceBadge compact /> : null}
                        <span className="text-xs text-muted-foreground">
                          {CONSULTATION_TYPE_LABELS[c.type]}
                        </span>
                      </div>
                    </div>

                    <StatusBadge status={c.status} />
                  </div>

                  {c.effectiveAddress ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <MapPin
                          className={cn(
                            "h-3.5 w-3.5 shrink-0",
                            isDom ? "text-domicilio" : "text-consultorio",
                          )}
                          aria-hidden="true"
                        />
                        <span className="truncate">{c.effectiveAddress}</span>
                      </span>

                      {isDom ? (
                        <RouteShortcuts address={c.effectiveAddress} compact />
                      ) : null}
                    </div>
                  ) : null}

                  {c.statusNote ? (
                    <p className="rounded-md bg-surface-muted/70 px-2.5 py-1.5 text-xs italic text-muted-foreground">
                      Obs.: {c.statusNote}
                    </p>
                  ) : null}

                  <div className="flex justify-end border-t border-border/60 pt-2">
                    <Link
                      href={`/agenda?view=day&date=${c.scheduledDate}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                    >
                      <span>Ver na Agenda</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
