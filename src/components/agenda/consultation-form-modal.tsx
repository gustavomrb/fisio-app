"use client";

import * as React from "react";
import { AlertTriangle, Building2, Home, X } from "lucide-react";
import {
  createConsultationAction,
  rescheduleConsultationAction,
  updateConsultationAction,
} from "@/app/actions/consultations";
import { Button } from "@/components/ui/button";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TimePickerInput } from "@/components/ui/time-picker-input";
import type {
  ConsultationModality,
  ConsultationType,
} from "@/lib/clinic-identity";
import { formatIsoDatePtBr } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import type {
  Consultation,
  ConsultationConflictItem,
} from "@/services/consultations";
import {
  CONSULTATION_STATUS_LABELS,
  CONSULTATION_TYPE_LABELS,
} from "./consultation-badges";

export interface AgendaPatientOption {
  id: string;
  name: string;
  address: string | null;
  status: "ativo" | "inativo";
}

export interface AgendaClinicDefaults {
  clinicName: string;
  clinicAddress: string | null;
  evaluationDurationMinutes: number;
  followUpDurationMinutes: number;
  scheduleStartHour: number;
  scheduleEndHour: number;
}

export type ConsultationModalState =
  | { open: false }
  | {
      open: true;
      mode: "create";
      initialDate: string;
      initialStartTime: string;
      initialPatientId?: string;
    }
  | {
      open: true;
      mode: "edit" | "reschedule";
      consultation: Consultation;
    };

interface ConsultationFormModalProps {
  modalState: ConsultationModalState;
  patients: AgendaPatientOption[];
  clinicDefaults: AgendaClinicDefaults;
  onClose: () => void;
  onSuccess: (consultation: Consultation) => void;
}

export function ConsultationFormModal({
  modalState,
  patients,
  clinicDefaults,
  onClose,
  onSuccess,
}: ConsultationFormModalProps) {
  if (!modalState.open) return null;

  const modalKey =
    modalState.mode === "create"
      ? `create-${modalState.initialDate}-${modalState.initialStartTime}-${modalState.initialPatientId ?? ""}`
      : `${modalState.mode}-${modalState.consultation.id}-${modalState.consultation.scheduledDate}-${modalState.consultation.startTime}-${modalState.consultation.durationMinutes}`;

  return (
    <ConsultationFormModalInner
      key={modalKey}
      modalState={modalState}
      patients={patients}
      clinicDefaults={clinicDefaults}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}

function ConsultationFormModalInner({
  modalState,
  patients,
  clinicDefaults,
  onClose,
  onSuccess,
}: Omit<ConsultationFormModalProps, "modalState"> & {
  modalState: Extract<ConsultationModalState, { open: true }>;
}) {
  const isReschedule = modalState.mode === "reschedule";
  const isEdit = modalState.mode === "edit";
  const editingConsultation =
    modalState.mode !== "create" ? modalState.consultation : null;

  const [patientId, setPatientId] = React.useState(() =>
    modalState.mode === "create"
      ? (modalState.initialPatientId ??
        patients.find((p) => p.status === "ativo")?.id ??
        "")
      : modalState.consultation.patientId,
  );
  const [type, setType] = React.useState<ConsultationType>(() =>
    modalState.mode === "create"
      ? "acompanhamento"
      : modalState.consultation.type,
  );
  const [modality, setModality] = React.useState<ConsultationModality>(() =>
    modalState.mode === "create"
      ? "consultorio"
      : modalState.consultation.modality,
  );
  const [scheduledDate, setScheduledDate] = React.useState(() =>
    modalState.mode === "create"
      ? modalState.initialDate
      : modalState.consultation.scheduledDate,
  );
  const [startTime, setStartTime] = React.useState(() =>
    modalState.mode === "create"
      ? modalState.initialStartTime
      : modalState.consultation.startTime,
  );
  const [durationMinutes, setDurationMinutes] = React.useState(() =>
    modalState.mode === "create"
      ? String(clinicDefaults.followUpDurationMinutes)
      : String(modalState.consultation.durationMinutes),
  );
  const [durationTouched, setDurationTouched] = React.useState(
    () => modalState.mode !== "create",
  );
  const [addressOverride, setAddressOverride] = React.useState(() =>
    modalState.mode === "create"
      ? ""
      : (modalState.consultation.addressOverride ?? ""),
  );

  const [submitting, setSubmitting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [conflicts, setConflicts] = React.useState<ConsultationConflictItem[]>(
    [],
  );

  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const selectablePatients = patients.filter(
    (p) => p.status === "ativo" || p.id === editingConsultation?.patientId,
  );
  const selectedPatient = selectablePatients.find((p) => p.id === patientId);

  function handleTypeChange(nextType: ConsultationType) {
    setType(nextType);
    if (!durationTouched && modalState.open && modalState.mode === "create") {
      const nextDuration =
        nextType === "avaliacao"
          ? clinicDefaults.evaluationDurationMinutes
          : clinicDefaults.followUpDurationMinutes;
      setDurationMinutes(String(nextDuration));
    }
    setConflicts([]);
  }

  async function submitForm(allowConflict: boolean) {
    setSubmitting(true);
    setErrorMessage(null);

    const parsedDuration = Number(durationMinutes);
    if (!Number.isInteger(parsedDuration) || parsedDuration < 5) {
      setErrorMessage("Informe uma duração válida (mínimo 5 minutos).");
      setSubmitting(false);
      return;
    }

    try {
      let result;
      if (modalState.open && modalState.mode === "create") {
        result = await createConsultationAction({
          patientId,
          type,
          modality,
          scheduledDate,
          startTime,
          durationMinutes: parsedDuration,
          addressOverride: modality === "domicilio" ? addressOverride : null,
          allowConflict,
        });
      } else if (modalState.open && modalState.mode === "reschedule") {
        result = await rescheduleConsultationAction(
          modalState.consultation.id,
          {
            scheduledDate,
            startTime,
            durationMinutes: parsedDuration,
            allowConflict,
          },
        );
      } else if (modalState.open && modalState.mode === "edit") {
        result = await updateConsultationAction(modalState.consultation.id, {
          patientId,
          type,
          modality,
          scheduledDate,
          startTime,
          durationMinutes: parsedDuration,
          addressOverride: modality === "domicilio" ? addressOverride : null,
          allowConflict,
        });
      } else {
        return;
      }

      if (result.status === "success") {
        setConflicts([]);
        onSuccess(result.consultation);
        onClose();
      } else if (result.status === "conflict") {
        setConflicts(result.conflicts);
        setErrorMessage(result.message);
      } else {
        setConflicts([]);
        setErrorMessage(result.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitForm(false);
  }

  const title = isReschedule
    ? "Remarcar Consulta"
    : isEdit
      ? "Editar Consulta"
      : "Nova Consulta";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="consultation-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-h-[92dvh] overflow-y-auto rounded-t-2xl sm:rounded-xl border border-border bg-surface p-5 shadow-xl sm:max-w-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h3
              id="consultation-modal-title"
              className="text-base font-semibold tracking-tight"
            >
              {title}
            </h3>
            {isReschedule && editingConsultation ? (
              <p className="text-xs text-muted-foreground">
                Remarcação in-place de {editingConsultation.patientName} (mantém
                o mesmo registro).
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-4">
          {!isReschedule ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="consulta-paciente">Paciente</Label>
                {selectablePatients.length === 0 ? (
                  <p className="rounded-md border border-border bg-surface-muted px-3 py-2 text-xs text-muted-foreground">
                    Nenhum Paciente ativo cadastrado. Cadastre um Paciente antes
                    de agendar.
                  </p>
                ) : (
                  <select
                    id="consulta-paciente"
                    value={patientId}
                    onChange={(e) => setPatientId(e.target.value)}
                    required
                    className="flex h-9 w-full rounded-md border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                  >
                    <option value="" disabled>
                      Selecione um Paciente
                    </option>
                    {selectablePatients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.status === "inativo" ? " (Inativo)" : ""}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Tipo</Label>
                  <div className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface-muted p-1">
                    {(["acompanhamento", "avaliacao"] as const).map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => handleTypeChange(item)}
                        className={cn(
                          "rounded-md px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                          type === item
                            ? "bg-surface text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {item === "avaliacao" ? "Avaliação" : "Acomp."}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label>Modalidade</Label>
                  <div className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface-muted p-1">
                    <button
                      type="button"
                      onClick={() => setModality("consultorio")}
                      className={cn(
                        "inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                        modality === "consultorio"
                          ? "bg-consultorio-soft text-consultorio shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Building2 className="h-3 w-3" aria-hidden="true" />
                      <span>Consult.</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setModality("domicilio")}
                      className={cn(
                        "inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                        modality === "domicilio"
                          ? "bg-domicilio-soft text-domicilio shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Home className="h-3 w-3" aria-hidden="true" />
                      <span>Domicílio</span>
                    </button>
                  </div>
                </div>
              </div>

              {modality === "consultorio" ? (
                <div className="rounded-md bg-consultorio-soft/70 px-3 py-2 text-xs text-consultorio">
                  <span className="font-medium">Local herdado:</span>{" "}
                  {clinicDefaults.clinicAddress ||
                    `${clinicDefaults.clinicName} (endereço não informado nas Configurações)`}
                </div>
              ) : (
                <div className="space-y-2 rounded-md border border-domicilio-border bg-domicilio-soft/50 p-3">
                  <p className="text-xs text-domicilio">
                    <span className="font-medium">Endereço padrão do Paciente:</span>{" "}
                    {selectedPatient?.address || "Não informado no cadastro"}
                  </p>
                  <div className="space-y-1">
                    <Label
                      htmlFor="consulta-endereco-override"
                      className="text-xs"
                    >
                      Sobrescrever endereço nesta Consulta (opcional)
                    </Label>
                    <Input
                      id="consulta-endereco-override"
                      value={addressOverride}
                      onChange={(e) => setAddressOverride(e.target.value)}
                      placeholder="Deixe vazio para usar o endereço do Paciente"
                    />
                  </div>
                </div>
              )}
            </>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="consulta-data">Data</Label>
              <DatePickerInput
                id="consulta-data"
                required
                popoverDirection="up"
                value={scheduledDate}
                onChange={(nextDate) => {
                  setScheduledDate(nextDate);
                  setConflicts([]);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="consulta-horario">Horário</Label>
              <TimePickerInput
                id="consulta-horario"
                required
                popoverDirection="up"
                value={startTime}
                onChange={(nextTime) => {
                  setStartTime(nextTime);
                  setConflicts([]);
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="consulta-duracao">Duração (min)</Label>
              <Input
                id="consulta-duracao"
                type="number"
                min={5}
                max={480}
                required
                value={durationMinutes}
                onChange={(e) => {
                  setDurationMinutes(e.target.value);
                  setDurationTouched(true);
                  setConflicts([]);
                }}
              />
            </div>
          </div>

          {conflicts.length > 0 ? (
            <div
              role="alert"
              className="space-y-2.5 rounded-lg border border-danger-border bg-danger-soft p-3 text-xs text-danger"
            >
              <div className="flex items-start gap-2 font-medium">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p>{errorMessage}</p>
                  <p className="mt-0.5 font-normal opacity-90">
                    Revise o horário ou confirme o encaixe explícito abaixo.
                  </p>
                </div>
              </div>

              <ul className="space-y-1 rounded-md bg-surface/80 p-2 text-foreground">
                {conflicts.map((conflict) => (
                  <li
                    key={conflict.id}
                    className="flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  >
                    <span className="font-medium">{conflict.patientName}</span>
                    <span className="font-mono-tabular text-muted-foreground">
                      {formatIsoDatePtBr(conflict.scheduledDate)} ·{" "}
                      {conflict.startTime}–{conflict.endTime} ·{" "}
                      {CONSULTATION_TYPE_LABELS[conflict.type]} (
                      {CONSULTATION_STATUS_LABELS[conflict.status]})
                    </span>
                  </li>
                ))}
              </ul>

              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  disabled={submitting}
                  onClick={() => void submitForm(true)}
                  className="bg-danger text-white hover:opacity-90"
                >
                  {submitting
                    ? "Confirmando..."
                    : "Confirmar encaixe mesmo assim"}
                </Button>
              </div>
            </div>
          ) : errorMessage ? (
            <p
              role="alert"
              className="rounded-md border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger"
            >
              {errorMessage}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={submitting}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={
                submitting ||
                (!isReschedule && selectablePatients.length === 0)
              }
            >
              {submitting
                ? "Salvando..."
                : isReschedule
                  ? "Salvar remarcação"
                  : isEdit
                    ? "Salvar alterações"
                    : "Agendar Consulta"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
