"use client";

import * as React from "react";
import {
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FilePlus2,
  NotebookPen,
  Send,
  X,
} from "lucide-react";
import {
  createAssessmentAction,
  createEvolutionAction,
} from "@/app/actions/medical-records";
import { Button } from "@/components/ui/button";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import { Textarea } from "@/components/ui/textarea";
import { formatIsoDatePtBr } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import type {
  ClinicalAssessment,
  ClinicalEvolution,
  LinkedConsultationSummary,
  PendingClinicalConsultation,
} from "@/services/medical-records";

export type ComposerMode = "avaliacao" | "evolucao";

export interface ComposerTarget {
  mode: ComposerMode;
  consultationId: string | null;
  assessmentDate?: string;
}

export interface ProntuarioComposerHandle {
  focusTarget: (target: ComposerTarget) => void;
}

interface ProntuarioComposerProps {
  patientId: string;
  todayIso: string;
  pendingConsultations: PendingClinicalConsultation[];
  realizedConsultationsWithoutEvolution: LinkedConsultationSummary[];
  latestAssessment: ClinicalAssessment | null;
  latestEvolution: ClinicalEvolution | null;
  composerRef?: React.Ref<ProntuarioComposerHandle>;
  onSaved: () => void;
}

const ASSESSMENT_PLACEHOLDER =
  "Queixa principal, história clínica, exame físico, testes funcionais, objetivos e plano terapêutico...";
const EVOLUTION_PLACEHOLDER =
  "Conduta realizada na Consulta, resposta do Paciente, exercícios/recursos aplicados e próximos passos...";

function formatConsultationOption(c: {
  scheduledDate: string;
  startTime: string;
  type: "avaliacao" | "acompanhamento";
  modality: "consultorio" | "domicilio";
}): string {
  const typeLabel = c.type === "avaliacao" ? "Avaliação" : "Acompanhamento";
  const modalityLabel =
    c.modality === "domicilio" ? "Domicílio" : "Consultório";
  return `${formatIsoDatePtBr(c.scheduledDate)} às ${c.startTime} — ${typeLabel} (${modalityLabel})`;
}

export function ProntuarioComposer({
  patientId,
  todayIso,
  pendingConsultations,
  realizedConsultationsWithoutEvolution,
  latestAssessment,
  latestEvolution,
  composerRef,
  onSaved,
}: ProntuarioComposerProps) {
  const firstPending = pendingConsultations[0] ?? null;

  const [manualOpen, setManualOpen] = React.useState<boolean>(false);
  const [mode, setMode] = React.useState<ComposerMode>(
    firstPending ? firstPending.requiredRecordType : "avaliacao",
  );
  const [selectedConsultationId, setSelectedConsultationId] = React.useState<
    string | null
  >(firstPending ? firstPending.id : null);
  const [assessmentDate, setAssessmentDate] = React.useState<string>(
    firstPending && firstPending.requiredRecordType === "avaliacao"
      ? firstPending.scheduledDate
      : todayIso,
  );
  const [content, setContent] = React.useState("");
  const [assessmentExpanded, setAssessmentExpanded] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);

  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);

  const isOpen = pendingConsultations.length > 0 || manualOpen;

  const pendingAssessmentConsultations = React.useMemo(
    () =>
      pendingConsultations.filter((c) => c.requiredRecordType === "avaliacao"),
    [pendingConsultations],
  );

  React.useImperativeHandle(
    composerRef,
    () => ({
      focusTarget(target: ComposerTarget) {
        setManualOpen(true);
        setMode(target.mode);
        setSelectedConsultationId(target.consultationId);
        if (target.mode === "avaliacao") {
          setAssessmentDate(target.assessmentDate ?? todayIso);
        }
        setError(null);
        setFeedback(null);
        requestAnimationFrame(() => {
          textareaRef.current?.focus();
          textareaRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
        });
      },
    }),
    [todayIso],
  );

  // If the previously selected consultation is no longer valid (e.g. after delete/save),
  // fall back cleanly during render without an effect.
  const effectiveConsultationId = React.useMemo(() => {
    if (mode === "evolucao") {
      const stillValid = realizedConsultationsWithoutEvolution.some(
        (c) => c.id === selectedConsultationId,
      );
      if (stillValid) return selectedConsultationId;
      const pendingEvol = pendingConsultations.find(
        (c) => c.requiredRecordType === "evolucao",
      );
      return (
        pendingEvol?.id ?? realizedConsultationsWithoutEvolution[0]?.id ?? null
      );
    }

    if (!selectedConsultationId) return null;
    const stillValid = pendingAssessmentConsultations.some(
      (c) => c.id === selectedConsultationId,
    );
    return stillValid ? selectedConsultationId : null;
  }, [
    mode,
    selectedConsultationId,
    pendingConsultations,
    pendingAssessmentConsultations,
    realizedConsultationsWithoutEvolution,
  ]);

  function openMode(nextMode: ComposerMode) {
    setManualOpen(true);
    setMode(nextMode);
    setError(null);
    setFeedback(null);

    if (nextMode === "avaliacao") {
      const pendingEval = pendingAssessmentConsultations[0] ?? null;
      setSelectedConsultationId(pendingEval ? pendingEval.id : null);
      setAssessmentDate(pendingEval ? pendingEval.scheduledDate : todayIso);
    } else {
      const pendingEvol =
        pendingConsultations.find((c) => c.requiredRecordType === "evolucao") ??
        realizedConsultationsWithoutEvolution[0] ??
        null;
      setSelectedConsultationId(pendingEvol ? pendingEvol.id : null);
    }

    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  }

  async function handleSubmit() {
    if (isSaving) return;
    const trimmed = content.trim();
    if (!trimmed) {
      setError("Informe o texto do registro clínico antes de salvar.");
      return;
    }

    setIsSaving(true);
    setError(null);
    setFeedback(null);

    try {
      if (mode === "avaliacao") {
        const result = await createAssessmentAction({
          patientId,
          consultationId: effectiveConsultationId,
          assessmentDate,
          content: trimmed,
        });
        if (result.status === "error") {
          setError(result.message);
          return;
        }
        setContent("");
        setFeedback(result.message);
        const remainingPending = pendingConsultations.filter(
          (c) => c.id !== effectiveConsultationId,
        );
        if (remainingPending.length > 0) {
          const next = remainingPending[0];
          setMode(next.requiredRecordType);
          setSelectedConsultationId(next.id);
          if (next.requiredRecordType === "avaliacao") {
            setAssessmentDate(next.scheduledDate);
          }
        } else {
          setSelectedConsultationId(null);
          setAssessmentDate(todayIso);
        }
        onSaved();
      } else {
        if (!effectiveConsultationId) {
          setError(
            "Selecione uma Consulta realizada para registrar a Evolução.",
          );
          return;
        }
        const result = await createEvolutionAction({
          consultationId: effectiveConsultationId,
          content: trimmed,
        });
        if (result.status === "error") {
          setError(result.message);
          return;
        }
        setContent("");
        setFeedback(result.message);
        const remainingPending = pendingConsultations.filter(
          (c) => c.id !== effectiveConsultationId,
        );
        if (remainingPending.length > 0) {
          const next = remainingPending[0];
          setMode(next.requiredRecordType);
          setSelectedConsultationId(next.id);
          if (next.requiredRecordType === "avaliacao") {
            setAssessmentDate(next.scheduledDate);
          }
        } else {
          const nextEvol = realizedConsultationsWithoutEvolution.find(
            (c) => c.id !== effectiveConsultationId,
          );
          setSelectedConsultationId(nextEvol ? nextEvol.id : null);
        }
        onSaved();
      }
    } finally {
      setIsSaving(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      void handleSubmit();
    }
  }

  // Collapsed bar when there are no pending consultations
  if (!isOpen) {
    return (
      <section
        aria-label="Novo registro clínico"
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3.5 print:hidden"
      >
        <div className="min-w-0">
          <p className="text-xs font-medium text-foreground">
            Prontuário em dia
          </p>
          <p className="text-[11px] text-muted-foreground">
            Registre uma nova Avaliação / reavaliação ou adicione uma Evolução
            em Consulta realizada.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => openMode("avaliacao")}
          >
            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Nova Avaliação</span>
          </Button>
          {realizedConsultationsWithoutEvolution.length > 0 ? (
            <Button
              type="button"
              size="sm"
              onClick={() => openMode("evolucao")}
            >
              <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Nova Evolução</span>
            </Button>
          ) : null}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Compositor clínico"
      className="space-y-3 print:hidden"
    >
      <div className="rounded-xl border border-border-strong bg-surface p-4 shadow-xs space-y-3">
        {/* Cabeçalho do compositor + seletor de tipo */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-muted p-0.5">
            <button
              type="button"
              onClick={() => openMode("evolucao")}
              disabled={realizedConsultationsWithoutEvolution.length === 0}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed",
                mode === "evolucao"
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Evolução</span>
            </button>
            <button
              type="button"
              onClick={() => openMode("avaliacao")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                mode === "avaliacao"
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Avaliação</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {pendingConsultations.length > 0 ? (
              <span className="inline-flex items-center rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-medium text-warn">
                {pendingConsultations.length === 1
                  ? "1 Consulta pendente"
                  : `${pendingConsultations.length} Consultas pendentes`}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setManualOpen(false);
                  setError(null);
                  setFeedback(null);
                }}
                aria-label="Recolher compositor"
                className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-muted hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Última Avaliação expansível logo acima do campo */}
        {latestAssessment ? (
          <div className="rounded-lg border border-border bg-surface-muted/60 px-3 py-2 text-xs">
            <button
              type="button"
              onClick={() => setAssessmentExpanded((prev) => !prev)}
              aria-expanded={assessmentExpanded}
              className="flex w-full items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="font-semibold text-foreground">
                  Última Avaliação
                </span>
                <span className="font-mono-tabular text-[11px] text-muted-foreground">
                  {formatIsoDatePtBr(latestAssessment.assessmentDate)}
                </span>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted-foreground">
                <span>{assessmentExpanded ? "Recolher" : "Expandir"}</span>
                {assessmentExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </span>
            </button>
            {assessmentExpanded ? (
              <p className="mt-2 whitespace-pre-wrap break-words border-t border-border/70 pt-2 text-xs leading-relaxed text-foreground">
                {latestAssessment.content}
              </p>
            ) : (
              <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">
                {latestAssessment.content}
              </p>
            )}
          </div>
        ) : null}

        {/* Vínculo com Consulta e data (quando Avaliação) */}
        {mode === "avaliacao" ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="composer-assessment-date"
                className="block text-[11px] font-medium text-muted-foreground"
              >
                Data da Avaliação
              </label>
              <DatePickerInput
                id="composer-assessment-date"
                value={assessmentDate}
                onChange={setAssessmentDate}
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="composer-assessment-consultation"
                className="block text-[11px] font-medium text-muted-foreground"
              >
                Vincular a Consulta de avaliação (opcional)
              </label>
              <select
                id="composer-assessment-consultation"
                value={effectiveConsultationId ?? ""}
                onChange={(e) => {
                  const nextId = e.target.value || null;
                  setSelectedConsultationId(nextId);
                  const found = pendingAssessmentConsultations.find(
                    (c) => c.id === nextId,
                  );
                  if (found) {
                    setAssessmentDate(found.scheduledDate);
                  }
                }}
                className="flex h-9 w-full rounded-md border border-border bg-surface px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              >
                <option value="">Avulsa (sem vínculo com Consulta)</option>
                {pendingAssessmentConsultations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {formatConsultationOption(c)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            <label
              htmlFor="composer-evolution-consultation"
              className="block text-[11px] font-medium text-muted-foreground"
            >
              Consulta realizada vinculada
            </label>
            <select
              id="composer-evolution-consultation"
              value={effectiveConsultationId ?? ""}
              onChange={(e) =>
                setSelectedConsultationId(e.target.value || null)
              }
              className="flex h-9 w-full rounded-md border border-border bg-surface px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
            >
              {realizedConsultationsWithoutEvolution.length === 0 ? (
                <option value="">
                  Nenhuma Consulta realizada disponível para Evolução
                </option>
              ) : (
                realizedConsultationsWithoutEvolution.map((c) => (
                  <option key={c.id} value={c.id}>
                    {formatConsultationOption(c)}
                  </option>
                ))
              )}
            </select>
          </div>
        )}

        {/* Campo de texto multilinha com Ctrl+Enter */}
        <div className="space-y-1.5">
          <Textarea
            ref={textareaRef}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={4}
            placeholder={
              mode === "avaliacao"
                ? ASSESSMENT_PLACEHOLDER
                : EVOLUTION_PLACEHOLDER
            }
            aria-label={
              mode === "avaliacao"
                ? "Texto da Avaliação"
                : "Texto da Evolução"
            }
            className="min-h-[112px] resize-y text-sm leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground">
              Pressione{" "}
              <kbd className="rounded border border-border bg-surface-muted px-1 py-0.5 font-mono text-[10px]">
                Ctrl+Enter
              </kbd>{" "}
              para salvar
            </span>
            <Button
              type="button"
              size="sm"
              disabled={
                isSaving ||
                !content.trim() ||
                (mode === "evolucao" && !effectiveConsultationId)
              }
              onClick={() => void handleSubmit()}
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isSaving
                  ? "Salvando..."
                  : mode === "avaliacao"
                    ? "Salvar Avaliação"
                    : "Salvar Evolução"}
              </span>
            </Button>
          </div>
        </div>

        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}

        {feedback ? (
          <p role="status" className="text-xs text-ok">
            {feedback}
          </p>
        ) : null}
      </div>

      {/* Última Evolução visível logo abaixo do compositor */}
      {latestEvolution ? (
        <div className="rounded-lg border border-border bg-surface-muted/40 px-3.5 py-2.5 text-xs space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-foreground">
              Última Evolução registrada
            </span>
            <span className="font-mono-tabular text-[11px] text-muted-foreground">
              {formatIsoDatePtBr(latestEvolution.consultation.scheduledDate)} •{" "}
              {latestEvolution.consultation.startTime}–
              {latestEvolution.consultation.endTime}
            </span>
          </div>
          <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-foreground">
            {latestEvolution.content}
          </p>
        </div>
      ) : null}
    </section>
  );
}
