"use client";

import * as React from "react";
import {
  AlertTriangle,
  Building2,
  Home,
  Package,
  Repeat,
  Wallet,
  X,
} from "lucide-react";
import {
  createConsultationAction,
  createWeeklyRecurrenceAction,
  previewWeeklyRecurrenceAction,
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
import {
  formatCentsToBrlInput,
  parseBrlInputToCents,
} from "@/lib/format";
import {
  addDays,
  findNextMatchingWeekdayDate,
  formatIsoDatePtBr,
  getWeekdayIndexMondayFirst,
} from "@/lib/schedule";
import { runOnlineMutation } from "@/lib/offline-mutation";
import { cn } from "@/lib/utils";
import type {
  Consultation,
  ConsultationConflictItem,
} from "@/services/consultations";
import type { ActivePackageOption } from "@/services/financial";
import type {
  RecurrenceEndType,
  RecurrencePreviewResult,
  RecurrenceScope,
} from "@/services/recurrences";
import {
  CONSULTATION_STATUS_LABELS,
  CONSULTATION_TYPE_LABELS,
} from "./consultation-badges";
import {
  RecurrenceScheduleFields,
  type WeekdayRuleDraft,
} from "./recurrence-schedule-fields";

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
  evaluationClinicPriceCents: number;
  evaluationHomePriceCents: number;
  followUpClinicPriceCents: number;
  followUpHomePriceCents: number;
  scheduleStartHour: number;
  scheduleEndHour: number;
}

function getDefaultPriceForTypeModality(
  defaults: AgendaClinicDefaults,
  type: ConsultationType,
  modality: ConsultationModality,
): number {
  if (type === "avaliacao") {
    return modality === "consultorio"
      ? defaults.evaluationClinicPriceCents
      : defaults.evaluationHomePriceCents;
  }
  return modality === "consultorio"
    ? defaults.followUpClinicPriceCents
    : defaults.followUpHomePriceCents;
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
  activePackagesByPatient: Record<string, ActivePackageOption[]>;
  clinicDefaults: AgendaClinicDefaults;
  onClose: () => void;
  onSuccess: (consultation: Consultation) => void;
}

export function ConsultationFormModal({
  modalState,
  patients,
  activePackagesByPatient,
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
      activePackagesByPatient={activePackagesByPatient}
      clinicDefaults={clinicDefaults}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}

function ConsultationFormModalInner({
  modalState,
  patients,
  activePackagesByPatient,
  clinicDefaults,
  onClose,
  onSuccess,
}: Omit<ConsultationFormModalProps, "modalState"> & {
  modalState: Extract<ConsultationModalState, { open: true }>;
}) {
  const isCreate = modalState.mode === "create";
  const isReschedule = modalState.mode === "reschedule";
  const isEdit = modalState.mode === "edit";
  const editingConsultation =
    modalState.mode !== "create" ? modalState.consultation : null;
  const isRecurringEdit = Boolean(editingConsultation?.recurrenceId);

  const [createKind, setCreateKind] = React.useState<"single" | "recurrence">(
    "single",
  );
  const [editScope, setEditScope] = React.useState<RecurrenceScope>("single");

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

  const initialPatientIdResolved =
    modalState.mode === "create"
      ? (modalState.initialPatientId ??
        patients.find((p) => p.status === "ativo")?.id ??
        "")
      : modalState.consultation.patientId;
  const initialSuggestedPackageId =
    modalState.mode === "create"
      ? ((activePackagesByPatient[initialPatientIdResolved] ?? []).find(
          (p) => p.availableCount > 0,
        )?.id ?? "")
      : (modalState.consultation.packageId ?? "");

  const [selectedPackageId, setSelectedPackageId] = React.useState<string>(
    initialSuggestedPackageId,
  );
  const [priceInput, setPriceInput] = React.useState<string>(() => {
    if (modalState.mode === "create") {
      return formatCentsToBrlInput(
        getDefaultPriceForTypeModality(
          clinicDefaults,
          "acompanhamento",
          "consultorio",
        ),
      );
    }
    const existingPrice =
      modalState.consultation.priceCents ??
      modalState.consultation.chargeAmountCents ??
      getDefaultPriceForTypeModality(
        clinicDefaults,
        modalState.consultation.type,
        modalState.consultation.modality,
      );
    return formatCentsToBrlInput(existingPrice);
  });
  const [priceTouched, setPriceTouched] = React.useState(
    () => modalState.mode !== "create",
  );
  const isPaidStandaloneLocked =
    isEdit && editingConsultation?.chargeStatus === "paga";

  // Recurrence state (only used when isCreate && createKind === "recurrence")
  const [recurrenceBaseDate, setRecurrenceBaseDate] = React.useState(() =>
    modalState.mode === "create"
      ? modalState.initialDate
      : modalState.consultation.scheduledDate,
  );
  const [recurrenceEndType, setRecurrenceEndType] =
    React.useState<RecurrenceEndType>("count");
  const [occurrenceCount, setOccurrenceCount] = React.useState("8");
  const [recurrenceEndDate, setRecurrenceEndDate] = React.useState(() =>
    modalState.mode === "create"
      ? addDays(modalState.initialDate, 28)
      : addDays(modalState.consultation.scheduledDate, 28),
  );
  const [weekdayRules, setWeekdayRules] = React.useState<WeekdayRuleDraft[]>(
    () => [
      {
        weekday: getWeekdayIndexMondayFirst(
          modalState.mode === "create"
            ? modalState.initialDate
            : modalState.consultation.scheduledDate,
        ),
        startTime:
          modalState.mode === "create"
            ? modalState.initialStartTime
            : modalState.consultation.startTime,
        durationMinutes: String(clinicDefaults.followUpDurationMinutes),
      },
    ],
  );
  const [recurrencePreview, setRecurrencePreview] =
    React.useState<RecurrencePreviewResult | null>(null);
  const [loadingPreview, setLoadingPreview] = React.useState(false);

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
  const patientActivePackages = activePackagesByPatient[patientId] ?? [];

  function handlePatientChange(nextPatientId: string) {
    setPatientId(nextPatientId);
    const nextPackages = activePackagesByPatient[nextPatientId] ?? [];
    const suggested = nextPackages.find((p) => p.availableCount > 0);
    setSelectedPackageId(suggested ? suggested.id : "");
    invalidateRecurrencePreview();
  }

  function maybeSyncDefaultPrice(
    nextType: ConsultationType,
    nextModality: ConsultationModality,
  ) {
    if (!priceTouched && isCreate) {
      setPriceInput(
        formatCentsToBrlInput(
          getDefaultPriceForTypeModality(clinicDefaults, nextType, nextModality),
        ),
      );
    }
  }

  function invalidateRecurrencePreview() {
    setRecurrencePreview(null);
    setConflicts([]);
    setErrorMessage(null);
  }

  function handleTypeChange(nextType: ConsultationType) {
    setType(nextType);
    const nextDuration =
      nextType === "avaliacao"
        ? clinicDefaults.evaluationDurationMinutes
        : clinicDefaults.followUpDurationMinutes;
    if (!durationTouched && isCreate) {
      setDurationMinutes(String(nextDuration));
      setWeekdayRules((prev) =>
        prev.map((rule) => ({
          ...rule,
          durationMinutes: String(nextDuration),
        })),
      );
    }
    maybeSyncDefaultPrice(nextType, modality);
    invalidateRecurrencePreview();
  }

  function syncRecurrenceStartDate(
    baseDate: string,
    rules: ReadonlyArray<WeekdayRuleDraft>,
  ) {
    const nextStart = findNextMatchingWeekdayDate(
      baseDate,
      rules.map((r) => r.weekday),
    );
    setScheduledDate(nextStart);
    setRecurrenceEndDate((prevEnd) =>
      prevEnd < nextStart ? addDays(nextStart, 28) : prevEnd,
    );
  }

  function handleToggleWeekday(weekday: number) {
    const exists = weekdayRules.some((r) => r.weekday === weekday);
    const nextRules = exists
      ? weekdayRules.filter((r) => r.weekday !== weekday)
      : [
          ...weekdayRules,
          {
            weekday,
            startTime: weekdayRules[0]?.startTime ?? startTime,
            durationMinutes:
              weekdayRules[0]?.durationMinutes ?? durationMinutes,
          },
        ].sort((a, b) => a.weekday - b.weekday);

    setWeekdayRules(nextRules);
    syncRecurrenceStartDate(recurrenceBaseDate, nextRules);
    invalidateRecurrencePreview();
  }

  function handleUpdateRule(
    weekday: number,
    patch: { startTime?: string; durationMinutes?: string },
  ) {
    setWeekdayRules((prev) =>
      prev.map((rule) =>
        rule.weekday === weekday ? { ...rule, ...patch } : rule,
      ),
    );
    if (patch.durationMinutes !== undefined) {
      setDurationTouched(true);
    }
    invalidateRecurrencePreview();
  }

  function buildRecurrencePayload() {
    if (!patientId) {
      setErrorMessage("Selecione um Paciente.");
      return null;
    }
    if (weekdayRules.length === 0) {
      setErrorMessage("Selecione ao menos um dia da semana.");
      return null;
    }

    const parsedRules: {
      weekday: number;
      startTime: string;
      durationMinutes: number;
    }[] = [];
    for (const rule of weekdayRules) {
      const parsedDur = Number(rule.durationMinutes);
      if (!Number.isInteger(parsedDur) || parsedDur < 5 || parsedDur > 480) {
        setErrorMessage(
          "Informe uma duração válida (entre 5 e 480 minutos) para cada dia selecionado.",
        );
        return null;
      }
      parsedRules.push({
        weekday: rule.weekday,
        startTime: rule.startTime,
        durationMinutes: parsedDur,
      });
    }

    const resolvedPackageId = selectedPackageId ? selectedPackageId : null;
    const parsedPriceCents = resolvedPackageId
      ? null
      : parseBrlInputToCents(priceInput);
    if (!resolvedPackageId && parsedPriceCents === null) {
      setErrorMessage("Informe um valor válido em reais (ou 0,00 para cortesia).");
      return null;
    }

    if (recurrenceEndType === "count") {
      const parsedCount = Number(occurrenceCount);
      if (
        !Number.isInteger(parsedCount) ||
        parsedCount < 1 ||
        parsedCount > 120
      ) {
        setErrorMessage(
          "Informe uma quantidade válida de Consultas (entre 1 e 120).",
        );
        return null;
      }
      return {
        patientId,
        type,
        modality,
        addressOverride: modality === "domicilio" ? addressOverride : null,
        packageId: resolvedPackageId,
        priceCents: parsedPriceCents,
        startDate: scheduledDate,
        endType: "count" as const,
        occurrenceCount: parsedCount,
        weekdayRules: parsedRules,
      };
    }

    return {
      patientId,
      type,
      modality,
      addressOverride: modality === "domicilio" ? addressOverride : null,
      packageId: resolvedPackageId,
      priceCents: parsedPriceCents,
      startDate: scheduledDate,
      endType: "until" as const,
      endDate: recurrenceEndDate,
      weekdayRules: parsedRules,
    };
  }

  async function requestRecurrencePreview() {
    setErrorMessage(null);
    const payload = buildRecurrencePayload();
    if (!payload) return;

    setLoadingPreview(true);
    try {
      const result = await runOnlineMutation(() =>
        previewWeeklyRecurrenceAction(payload),
      );
      if (result.status === "success") {
        setRecurrencePreview(result.preview);
        if (result.preview.totalOccurrences === 0) {
          setErrorMessage(
            "Nenhuma Consulta é gerada no período informado para os dias selecionados.",
          );
        }
      } else {
        setRecurrencePreview(null);
        setErrorMessage(result.message);
      }
    } finally {
      setLoadingPreview(false);
    }
  }

  async function submitRecurrence(allowConflict: boolean) {
    setErrorMessage(null);
    const payload = buildRecurrencePayload();
    if (!payload) return;

    setSubmitting(true);
    try {
      const result = await runOnlineMutation(() =>
        createWeeklyRecurrenceAction({
          ...payload,
          allowConflict,
        }),
      );
      if (result.status === "success") {
        const first = result.consultations[0];
        if (first) {
          onSuccess(first);
        }
        onClose();
      } else if (result.status === "conflict") {
        setErrorMessage(result.message);
        // Refresh preview so user sees the latest conflicts inline
        const refreshed = await runOnlineMutation(() =>
          previewWeeklyRecurrenceAction(payload),
        );
        if (refreshed.status === "success") {
          setRecurrencePreview(refreshed.preview);
        }
      } else {
        setErrorMessage(result.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function submitForm(allowConflict: boolean) {
    if (isCreate && createKind === "recurrence") {
      if (!recurrencePreview) {
        await requestRecurrencePreview();
        return;
      }
      await submitRecurrence(allowConflict);
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    const parsedDuration = Number(durationMinutes);
    if (!Number.isInteger(parsedDuration) || parsedDuration < 5) {
      setErrorMessage("Informe uma duração válida (mínimo 5 minutos).");
      setSubmitting(false);
      return;
    }

    const resolvedPackageId = selectedPackageId ? selectedPackageId : null;
    const parsedPriceCents =
      isReschedule || resolvedPackageId
        ? null
        : parseBrlInputToCents(priceInput);
    if (!isReschedule && !resolvedPackageId && parsedPriceCents === null) {
      setErrorMessage("Informe um valor válido em reais (ou 0,00 para cortesia).");
      setSubmitting(false);
      return;
    }

    try {
      let result;
      if (modalState.open && modalState.mode === "create") {
        result = await runOnlineMutation(() =>
          createConsultationAction({
            patientId,
            type,
            modality,
            scheduledDate,
            startTime,
            durationMinutes: parsedDuration,
            addressOverride: modality === "domicilio" ? addressOverride : null,
            packageId: resolvedPackageId,
            priceCents: parsedPriceCents,
            allowConflict,
          }),
        );
      } else if (modalState.open && modalState.mode === "reschedule") {
        result = await runOnlineMutation(() =>
          rescheduleConsultationAction(modalState.consultation.id, {
            scheduledDate,
            startTime,
            durationMinutes: parsedDuration,
            allowConflict,
            scope: isRecurringEdit ? editScope : "single",
          }),
        );
      } else if (modalState.open && modalState.mode === "edit") {
        result = await runOnlineMutation(() =>
          updateConsultationAction(modalState.consultation.id, {
            patientId,
            type,
            modality,
            scheduledDate,
            startTime,
            durationMinutes: parsedDuration,
            addressOverride: modality === "domicilio" ? addressOverride : null,
            packageId: resolvedPackageId,
            priceCents: parsedPriceCents,
            allowConflict,
            scope: isRecurringEdit ? editScope : "single",
          }),
        );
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

  const isRecurrenceCreate = isCreate && createKind === "recurrence";
  const recurrenceHasConflicts =
    (recurrencePreview?.conflictOccurrenceCount ?? 0) > 0;

  const title = isReschedule
    ? "Remarcar Consulta"
    : isEdit
      ? "Editar Consulta"
      : isRecurrenceCreate
        ? "Nova Recorrência Semanal"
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
          {/* Alternador Consulta única vs Recorrência semanal */}
          {isCreate ? (
            <div
              role="group"
              aria-label="Modo de criação de Consulta"
              className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface-muted p-1"
            >
              <button
                type="button"
                aria-pressed={createKind === "single"}
                onClick={() => {
                  setCreateKind("single");
                  invalidateRecurrencePreview();
                }}
                className={cn(
                  "rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  createKind === "single"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Consulta única
              </button>
              <button
                type="button"
                aria-pressed={createKind === "recurrence"}
                onClick={() => {
                  setCreateKind("recurrence");
                  setRecurrenceBaseDate(scheduledDate);
                  syncRecurrenceStartDate(scheduledDate, weekdayRules);
                  invalidateRecurrencePreview();
                }}
                className={cn(
                  "inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  createKind === "recurrence"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Recorrência semanal</span>
              </button>
            </div>
          ) : null}

          {/* Escolha de escopo para edição/remarcação de Consulta recorrente */}
          {isRecurringEdit ? (
            <div className="space-y-1.5 rounded-lg border border-border bg-surface-muted/50 p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                <Repeat className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                <span>Aplicar alteração em</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                <button
                  type="button"
                  aria-pressed={editScope === "single"}
                  onClick={() => {
                    setEditScope("single");
                    setConflicts([]);
                    setErrorMessage(null);
                  }}
                  className={cn(
                    "rounded-md border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer",
                    editScope === "single"
                      ? "border-primary bg-surface font-medium text-foreground shadow-xs"
                      : "border-border bg-surface/50 text-muted-foreground hover:text-foreground",
                  )}
                >
                  Só esta Consulta
                </button>
                <button
                  type="button"
                  aria-pressed={editScope === "this_and_following"}
                  onClick={() => {
                    setEditScope("this_and_following");
                    setConflicts([]);
                    setErrorMessage(null);
                  }}
                  className={cn(
                    "rounded-md border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer",
                    editScope === "this_and_following"
                      ? "border-primary bg-surface font-medium text-foreground shadow-xs"
                      : "border-border bg-surface/50 text-muted-foreground hover:text-foreground",
                  )}
                >
                  Esta e as próximas
                </button>
              </div>
              {editScope === "this_and_following" ? (
                <p className="text-[11px] text-muted-foreground">
                  Afeta apenas Consultas ainda agendadas a partir desta data,
                  preservando o histórico já realizado.
                </p>
              ) : null}
            </div>
          ) : null}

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
                    onChange={(e) => handlePatientChange(e.target.value)}
                    disabled={isPaidStandaloneLocked}
                    required
                    className="flex h-9 w-full rounded-md border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-60"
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
                      onClick={() => {
                        setModality("consultorio");
                        maybeSyncDefaultPrice(type, "consultorio");
                        invalidateRecurrencePreview();
                      }}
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
                      onClick={() => {
                        setModality("domicilio");
                        maybeSyncDefaultPrice(type, "domicilio");
                        invalidateRecurrencePreview();
                      }}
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
                      Sobrescrever endereço{" "}
                      {isRecurrenceCreate ? "na série" : "nesta Consulta"}{" "}
                      (opcional)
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
              {/* Vínculo financeiro (Pacote ativo ou Consulta avulsa) */}
              <div className="space-y-2.5 rounded-lg border border-border bg-surface-muted/40 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                    {selectedPackageId ? (
                      <Package
                        className="h-3.5 w-3.5 text-consultorio"
                        aria-hidden="true"
                      />
                    ) : (
                      <Wallet
                        className="h-3.5 w-3.5 text-muted-foreground"
                        aria-hidden="true"
                      />
                    )}
                    <span>Cobrança / Pacote</span>
                  </span>
                  {patientActivePackages.length > 0 && !isPaidStandaloneLocked ? (
                    <span className="text-[11px] text-consultorio font-medium">
                      {patientActivePackages.length === 1
                        ? "Pacote ativo disponível"
                        : `${patientActivePackages.length} Pacotes ativos`}
                    </span>
                  ) : null}
                </div>

                {isPaidStandaloneLocked ? (
                  <p className="text-[11px] text-warn">
                    Cobrança avulsa já paga ({priceInput ? `R$ ${priceInput}` : ""}) — não é possível alterar o vínculo financeiro nem o valor.
                  </p>
                ) : (
                  <>
                    {patientActivePackages.length > 0 ||
                    editingConsultation?.packageId ? (
                      <div className="space-y-1">
                        <Label
                          htmlFor="consulta-pacote"
                          className="text-[11px] text-muted-foreground"
                        >
                          Vínculo financeiro
                        </Label>
                        <select
                          id="consulta-pacote"
                          value={selectedPackageId}
                          onChange={(e) => {
                            setSelectedPackageId(e.target.value);
                            invalidateRecurrencePreview();
                          }}
                          className="flex h-9 w-full rounded-md border border-border bg-surface px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                        >
                          <option value="">
                            Consulta avulsa (gera Cobrança individual)
                          </option>
                          {patientActivePackages.map((pkg) => (
                            <option key={pkg.id} value={pkg.id}>
                              Pacote de {pkg.totalConsultations} Consultas —{" "}
                              {pkg.availableCount} livre(s) de{" "}
                              {pkg.totalConsultations} (ref.{" "}
                              {formatIsoDatePtBr(pkg.referenceDate)})
                            </option>
                          ))}
                          {editingConsultation?.packageId &&
                          !patientActivePackages.some(
                            (p) => p.id === editingConsultation.packageId,
                          ) ? (
                            <option value={editingConsultation.packageId}>
                              Pacote atual vinculado
                            </option>
                          ) : null}
                        </select>
                      </div>
                    ) : null}

                    {!selectedPackageId ? (
                      <div className="space-y-1">
                        <Label
                          htmlFor="consulta-valor"
                          className="text-[11px] text-muted-foreground"
                        >
                          Valor avulso (R$)
                        </Label>
                        <Input
                          id="consulta-valor"
                          value={priceInput}
                          onChange={(e) => {
                            setPriceInput(e.target.value);
                            setPriceTouched(true);
                          }}
                          placeholder="0,00"
                          inputMode="decimal"
                          className="h-9 bg-surface text-xs font-mono-tabular"
                        />
                        <p className="text-[11px] text-muted-foreground">
                          Informe <span className="font-mono-tabular">0,00</span>{" "}
                          para cortesia/retorno sem gerar Cobrança.
                        </p>
                      </div>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">
                        Esta Consulta reservará vaga no Pacote selecionado sem
                        gerar Cobrança avulsa.
                      </p>
                    )}
                  </>
                )}
              </div>
            </>
          ) : null}

          {isRecurrenceCreate ? (
            <RecurrenceScheduleFields
              startDate={scheduledDate}
              onStartDateChange={(nextDate) => {
                setRecurrenceBaseDate(nextDate);
                syncRecurrenceStartDate(nextDate, weekdayRules);
                invalidateRecurrencePreview();
              }}
              endType={recurrenceEndType}
              onEndTypeChange={(nextType) => {
                setRecurrenceEndType(nextType);
                invalidateRecurrencePreview();
              }}
              occurrenceCount={occurrenceCount}
              onOccurrenceCountChange={(val) => {
                setOccurrenceCount(val);
                invalidateRecurrencePreview();
              }}
              endDate={recurrenceEndDate}
              onEndDateChange={(nextDate) => {
                setRecurrenceEndDate(nextDate);
                invalidateRecurrencePreview();
              }}
              weekdayRules={weekdayRules}
              onToggleWeekday={handleToggleWeekday}
              onUpdateRule={handleUpdateRule}
              preview={recurrencePreview}
              loadingPreview={loadingPreview}
              onRequestPreview={() => void requestRecurrencePreview()}
            />
          ) : (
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
          )}

          {/* Alerta de conflito para criação única ou edição/remarcação */}
          {!isRecurrenceCreate && conflicts.length > 0 ? (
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
                  className="bg-danger text-white dark:text-zinc-950 hover:opacity-90"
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

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={submitting || loadingPreview}
            >
              Cancelar
            </Button>

            {isRecurrenceCreate ? (
              !recurrencePreview ? (
                <Button
                  type="submit"
                  disabled={
                    loadingPreview ||
                    selectablePatients.length === 0 ||
                    weekdayRules.length === 0
                  }
                >
                  {loadingPreview
                    ? "Gerando prévia..."
                    : "Visualizar prévia"}
                </Button>
              ) : recurrenceHasConflicts ? (
                <Button
                  type="button"
                  disabled={
                    submitting || recurrencePreview.totalOccurrences === 0
                  }
                  onClick={() => void submitRecurrence(true)}
                  className="bg-danger text-white dark:text-zinc-950 hover:opacity-90"
                >
                  {submitting
                    ? "Agendando..."
                    : `Confirmar encaixe e agendar ${recurrencePreview.totalOccurrences} ${
                        recurrencePreview.totalOccurrences === 1
                          ? "Consulta"
                          : "Consultas"
                      }`}
                </Button>
              ) : (
                <Button
                  type="submit"
                  disabled={
                    submitting || recurrencePreview.totalOccurrences === 0
                  }
                >
                  {submitting
                    ? "Agendando..."
                    : `Agendar ${recurrencePreview.totalOccurrences} ${
                        recurrencePreview.totalOccurrences === 1
                          ? "Consulta"
                          : "Consultas"
                      }`}
                </Button>
              )
            ) : (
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
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
