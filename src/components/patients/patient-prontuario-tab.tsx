"use client";

import * as React from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  ClipboardCheck,
  NotebookPen,
  Pencil,
  Printer,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  deleteAssessmentAction,
  deleteEvolutionAction,
  updateAssessmentAction,
  updateEvolutionAction,
} from "@/app/actions/medical-records";
import {
  CONSULTATION_TYPE_LABELS,
  ModalityBadge,
} from "@/components/agenda/consultation-badges";
import { Button } from "@/components/ui/button";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  loadClinicalDraft,
  removeClinicalDraft,
  saveClinicalDraft,
  type ClinicalDraftScope,
} from "@/lib/clinical-drafts";
import { matchesSearchQuery } from "@/lib/clinical-text";
import { runOnlineMutation } from "@/lib/offline-mutation";
import { formatIsoDatePtBr } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import type {
  ClinicalAssessment,
  ClinicalEvolution,
  ClinicalRecordFilter,
  MedicalRecordEntry,
  PatientMedicalRecord,
} from "@/services/medical-records";
import { HighlightedText } from "./highlighted-text";
import {
  ProntuarioComposer,
  type ProntuarioComposerHandle,
} from "./prontuario-composer";
import {
  ProntuarioPrintView,
  type ProntuarioPrintClinicInfo,
  type ProntuarioPrintPatientInfo,
} from "./prontuario-print-view";

interface PatientProntuarioTabProps {
  record: PatientMedicalRecord;
  todayIso: string;
  clinic: ProntuarioPrintClinicInfo;
  patient: ProntuarioPrintPatientInfo;
}

function formatNowPtBr(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const yyyy = now.getFullYear();
  const hh = String(now.getHours()).padStart(2, "0");
  const min = String(now.getMinutes()).padStart(2, "0");
  return `${dd}/${mm}/${yyyy} às ${hh}:${min}`;
}

export function PatientProntuarioTab({
  record,
  todayIso,
  clinic,
  patient,
}: PatientProntuarioTabProps) {
  const router = useRouter();
  const [filter, setFilter] = React.useState<ClinicalRecordFilter>("all");
  const [searchQuery, setSearchQuery] = React.useState("");
  const composerRef = React.useRef<ProntuarioComposerHandle | null>(null);

  // Inline edit state
  const [editingKey, setEditingKey] = React.useState<string | null>(null);
  const [editingScope, setEditingScope] =
    React.useState<ClinicalDraftScope | null>(null);
  const [editDraftRestored, setEditDraftRestored] = React.useState(false);
  const [editContent, setEditContent] = React.useState("");
  const [editDate, setEditDate] = React.useState("");
  const [isSavingEdit, setIsSavingEdit] = React.useState(false);

  // Inline delete confirmation state
  const [confirmDeleteKey, setConfirmDeleteKey] = React.useState<string | null>(
    null,
  );
  const [isDeletingKey, setIsDeletingKey] = React.useState<string | null>(null);

  const [actionError, setActionError] = React.useState<string | null>(null);
  const [generatedAtLabel, setGeneratedAtLabel] = React.useState<string>(() =>
    formatIsoDatePtBr(todayIso),
  );

  const visibleEntries = React.useMemo(() => {
    const trimmedSearch = searchQuery.trim();
    return record.entries.filter((entry) => {
      if (filter === "assessments" && entry.kind !== "assessment") return false;
      if (filter === "evolutions" && entry.kind !== "evolution") return false;

      if (trimmedSearch) {
        if (entry.kind === "pending_consultation") return false;
        const text =
          entry.kind === "assessment"
            ? entry.assessment.content
            : entry.evolution.content;
        return matchesSearchQuery(text, trimmedSearch);
      }
      return true;
    });
  }, [record.entries, filter, searchQuery]);

  // Print view: ascending chronological order, respecting active type filter
  const printEntriesAsc = React.useMemo(() => {
    const filteredByType = record.entries.filter((entry) => {
      if (entry.kind === "pending_consultation") return false;
      if (filter === "assessments") return entry.kind === "assessment";
      if (filter === "evolutions") return entry.kind === "evolution";
      return true;
    });
    return [...filteredByType].reverse();
  }, [record.entries, filter]);

  function startEditAssessment(entryId: string, assessment: ClinicalAssessment) {
    const scope: ClinicalDraftScope = {
      kind: "edit",
      mode: "avaliacao",
      recordId: assessment.id,
    };
    const draft = loadClinicalDraft(scope);
    setEditingKey(entryId);
    setEditingScope(scope);
    setEditContent(draft ? draft.content : assessment.content);
    setEditDate(draft?.assessmentDate ?? assessment.assessmentDate);
    setEditDraftRestored(Boolean(draft));
    setConfirmDeleteKey(null);
    setActionError(null);
  }

  function startEditEvolution(entryId: string, evolution: ClinicalEvolution) {
    const scope: ClinicalDraftScope = {
      kind: "edit",
      mode: "evolucao",
      recordId: evolution.id,
    };
    const draft = loadClinicalDraft(scope);
    setEditingKey(entryId);
    setEditingScope(scope);
    setEditContent(draft ? draft.content : evolution.content);
    setEditDraftRestored(Boolean(draft));
    setConfirmDeleteKey(null);
    setActionError(null);
  }

  function handleEditContentChange(nextContent: string) {
    setEditContent(nextContent);
    if (editingScope) {
      saveClinicalDraft(editingScope, {
        content: nextContent,
        assessmentDate:
          editingScope.mode === "avaliacao" ? editDate : undefined,
      });
    }
  }

  function handleEditDateChange(nextDate: string) {
    setEditDate(nextDate);
    if (editingScope && editContent.trim()) {
      saveClinicalDraft(editingScope, {
        content: editContent,
        assessmentDate: nextDate,
      });
    }
  }

  function cancelEdit() {
    if (editingScope) {
      removeClinicalDraft(editingScope);
    }
    setEditingKey(null);
    setEditingScope(null);
    setEditDraftRestored(false);
    setEditContent("");
    setEditDate("");
    setActionError(null);
  }

  async function saveEditAssessment(id: string) {
    if (isSavingEdit) return;
    setIsSavingEdit(true);
    setActionError(null);
    try {
      const result = await runOnlineMutation(() =>
        updateAssessmentAction(id, {
          assessmentDate: editDate,
          content: editContent,
        }),
      );
      if (result.status === "error") {
        setActionError(result.message);
        return;
      }
      removeClinicalDraft({ kind: "edit", mode: "avaliacao", recordId: id });
      cancelEdit();
      router.refresh();
    } finally {
      setIsSavingEdit(false);
    }
  }

  async function saveEditEvolution(id: string) {
    if (isSavingEdit) return;
    setIsSavingEdit(true);
    setActionError(null);
    try {
      const result = await runOnlineMutation(() =>
        updateEvolutionAction(id, {
          content: editContent,
        }),
      );
      if (result.status === "error") {
        setActionError(result.message);
        return;
      }
      removeClinicalDraft({ kind: "edit", mode: "evolucao", recordId: id });
      cancelEdit();
      router.refresh();
    } finally {
      setIsSavingEdit(false);
    }
  }

  async function confirmDelete(entry: MedicalRecordEntry) {
    if (entry.kind === "pending_consultation") return;
    setIsDeletingKey(entry.id);
    setActionError(null);
    try {
      const result = await runOnlineMutation(() =>
        entry.kind === "assessment"
          ? deleteAssessmentAction(entry.assessment.id)
          : deleteEvolutionAction(entry.evolution.id),
      );
      if (result.status === "error") {
        setActionError(result.message);
        return;
      }
      setConfirmDeleteKey(null);
      router.refresh();
    } finally {
      setIsDeletingKey(null);
    }
  }

  function handlePrint() {
    flushSync(() => {
      setGeneratedAtLabel(formatNowPtBr());
    });
    window.print();
  }

  const filterButtons: readonly {
    id: ClinicalRecordFilter;
    label: string;
    count: number;
  }[] = [
    { id: "all", label: "Tudo", count: record.counts.total },
    { id: "assessments", label: "Avaliações", count: record.counts.assessments },
    { id: "evolutions", label: "Evoluções", count: record.counts.evolutions },
  ];

  return (
    <div className="space-y-4">
      {/* Compositor inline no topo */}
      <ProntuarioComposer
        patientId={record.patientId}
        todayIso={todayIso}
        pendingConsultations={record.pendingConsultations}
        realizedConsultationsWithoutEvolution={
          record.realizedConsultationsWithoutEvolution
        }
        latestAssessment={record.latestAssessment}
        latestEvolution={record.latestEvolution}
        composerRef={composerRef}
        onSaved={() => router.refresh()}
      />

      {/* Barra de filtros, busca e impressão */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <div
          role="group"
          aria-label="Filtrar Prontuário por tipo"
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-muted p-1 self-start"
        >
          {filterButtons.map((btn) => {
            const active = filter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(btn.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                  active
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span>{btn.label}</span>
                <span className="font-mono-tabular text-[11px] opacity-75">
                  {btn.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-1 items-center gap-2 sm:max-w-md sm:justify-end">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar no Prontuário..."
              aria-label="Buscar palavra-chave no Prontuário"
              className="h-8 pl-8 pr-7 text-xs"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Limpar busca"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handlePrint}
            className="h-8 shrink-0 text-xs"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Imprimir / PDF</span>
          </Button>
        </div>
      </div>

      {actionError ? (
        <p role="alert" className="text-xs text-danger print:hidden">
          {actionError}
        </p>
      ) : null}

      {/* Linha do tempo em ordem cronológica reversa */}
      <section
        aria-label="Linha do tempo do Prontuário"
        className="space-y-3 print:hidden"
      >
        {visibleEntries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-surface p-6 text-center space-y-1.5">
            <p className="text-sm font-medium text-foreground">
              {searchQuery.trim()
                ? "Nenhum registro encontrado para esta busca."
                : filter === "assessments"
                  ? "Nenhuma Avaliação registrada ainda."
                  : filter === "evolutions"
                    ? "Nenhuma Evolução registrada ainda."
                    : "O Prontuário deste Paciente ainda não possui registros."}
            </p>
            <p className="text-xs text-muted-foreground">
              {searchQuery.trim()
                ? "Tente buscar por outra palavra-chave ou limpe o filtro."
                : "Registre uma Avaliação ou marque uma Consulta como realizada para iniciar o Prontuário."}
            </p>
          </div>
        ) : (
          visibleEntries.map((entry) => {
            if (entry.kind === "pending_consultation") {
              const c = entry.consultation;
              const isEval = c.requiredRecordType === "avaliacao";
              return (
                <article
                  key={entry.id}
                  className="rounded-xl border border-domicilio-border bg-warn-soft/50 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-semibold text-warn">
                          <AlertCircle
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                          <span>
                            {isEval
                              ? "Pendência: Avaliação"
                              : "Pendência: Evolução"}
                          </span>
                        </span>
                        <ModalityBadge modality={c.modality} compact />
                        <span className="text-[11px] text-muted-foreground">
                          {CONSULTATION_TYPE_LABELS[c.type]}
                        </span>
                      </div>
                      <p className="font-mono-tabular text-xs font-medium text-foreground">
                        {formatIsoDatePtBr(c.scheduledDate)} • {c.startTime} –{" "}
                        {c.endTime}
                      </p>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      onClick={() =>
                        composerRef.current?.focusTarget({
                          mode: c.requiredRecordType,
                          consultationId: c.id,
                          assessmentDate: c.scheduledDate,
                        })
                      }
                    >
                      <span>
                        {isEval ? "Registrar Avaliação" : "Registrar Evolução"}
                      </span>
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Consulta realizada sem{" "}
                    {isEval ? "Avaliação vinculada" : "Evolução registrada"}.
                  </p>
                </article>
              );
            }

            if (entry.kind === "assessment") {
              const { assessment } = entry;
              const isEditing = editingKey === entry.id;
              const isConfirmingDelete = confirmDeleteKey === entry.id;
              const isDeleting = isDeletingKey === entry.id;

              return (
                <article
                  key={entry.id}
                  className="rounded-xl border border-border bg-surface p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-consultorio-soft px-2 py-0.5 text-[11px] font-semibold text-consultorio">
                          <ClipboardCheck
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                          <span>Avaliação</span>
                        </span>
                        {assessment.consultation ? (
                          <ModalityBadge
                            modality={assessment.consultation.modality}
                            compact
                          />
                        ) : (
                          <span className="inline-flex items-center rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                            Avulsa
                          </span>
                        )}
                      </div>
                      <p className="font-mono-tabular text-xs text-muted-foreground">
                        {formatIsoDatePtBr(assessment.assessmentDate)}
                        {assessment.consultation
                          ? ` • ${assessment.consultation.startTime} – ${assessment.consultation.endTime}`
                          : ""}
                      </p>
                    </div>

                    {!isEditing && !isConfirmingDelete ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            startEditAssessment(entry.id, assessment)
                          }
                          aria-label="Editar Avaliação"
                          className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-surface-muted hover:text-foreground cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteKey(entry.id);
                            setEditingKey(null);
                            setActionError(null);
                          }}
                          aria-label="Excluir Avaliação"
                          className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-danger-soft hover:text-danger cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ) : null}
                  </div>

                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="max-w-[200px] space-y-1">
                        <label
                          htmlFor={`edit-assessment-date-${assessment.id}`}
                          className="block text-[11px] font-medium text-muted-foreground"
                        >
                          Data da Avaliação
                        </label>
                        <DatePickerInput
                          id={`edit-assessment-date-${assessment.id}`}
                          value={editDate}
                          onChange={handleEditDateChange}
                        />
                      </div>
                      <Textarea
                        value={editContent}
                        onChange={(e) => handleEditContentChange(e.target.value)}
                        onKeyDown={(e) => {
                          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                            e.preventDefault();
                            void saveEditAssessment(assessment.id);
                          }
                        }}
                        rows={4}
                        className="text-sm leading-relaxed"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {editDraftRestored ? (
                          <span className="text-[11px] text-consultorio">
                            Rascunho restaurado localmente
                          </span>
                        ) : (
                          <span />
                        )}
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isSavingEdit}
                            onClick={cancelEdit}
                          >
                            Cancelar
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            disabled={isSavingEdit || !editContent.trim()}
                            onClick={() => void saveEditAssessment(assessment.id)}
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {isSavingEdit ? "Salvando..." : "Salvar alterações"}
                            </span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <HighlightedText
                      text={assessment.content}
                      query={searchQuery}
                    />
                  )}

                  {isConfirmingDelete ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger-border bg-danger-soft/60 px-3 py-2 text-xs">
                      <span className="font-medium text-danger">
                        Confirmar exclusão desta Avaliação?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteKey(null)}
                          className="h-7 text-xs"
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={isDeleting}
                          onClick={() => void confirmDelete(entry)}
                          className="h-7 bg-danger text-white dark:text-zinc-950 hover:opacity-90 text-xs"
                        >
                          {isDeleting ? "Excluindo..." : "Excluir"}
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </article>
              );
            }

            // Evolution card
            const { evolution } = entry;
            const isEditing = editingKey === entry.id;
            const isConfirmingDelete = confirmDeleteKey === entry.id;
            const isDeleting = isDeletingKey === entry.id;

            return (
              <article
                key={entry.id}
                className="rounded-xl border border-border bg-surface p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
                        <NotebookPen className="h-3 w-3" aria-hidden="true" />
                        <span>Evolução</span>
                      </span>
                      <ModalityBadge
                        modality={evolution.consultation.modality}
                        compact
                      />
                      <span className="text-[11px] text-muted-foreground">
                        {CONSULTATION_TYPE_LABELS[evolution.consultation.type]}
                      </span>
                    </div>
                    <p className="font-mono-tabular text-xs text-muted-foreground">
                      {formatIsoDatePtBr(evolution.consultation.scheduledDate)}{" "}
                      • {evolution.consultation.startTime} –{" "}
                      {evolution.consultation.endTime}
                    </p>
                  </div>

                  {!isEditing && !isConfirmingDelete ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => startEditEvolution(entry.id, evolution)}
                        aria-label="Editar Evolução"
                        className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-surface-muted hover:text-foreground cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Editar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteKey(entry.id);
                          setEditingKey(null);
                          setActionError(null);
                        }}
                        aria-label="Excluir Evolução"
                        className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-danger-soft hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}
                </div>

                {isEditing ? (
                  <div className="space-y-2.5">
                    <Textarea
                      value={editContent}
                      onChange={(e) => handleEditContentChange(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                          e.preventDefault();
                          void saveEditEvolution(evolution.id);
                        }
                      }}
                      rows={4}
                      className="text-sm leading-relaxed"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {editDraftRestored ? (
                        <span className="text-[11px] text-consultorio">
                          Rascunho restaurado localmente
                        </span>
                      ) : (
                        <span />
                      )}
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isSavingEdit}
                          onClick={cancelEdit}
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={isSavingEdit || !editContent.trim()}
                          onClick={() => void saveEditEvolution(evolution.id)}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {isSavingEdit ? "Salvando..." : "Salvar alterações"}
                          </span>
                        </Button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <HighlightedText
                    text={evolution.content}
                    query={searchQuery}
                  />
                )}

                {isConfirmingDelete ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-danger-border bg-danger-soft/60 px-3 py-2 text-xs">
                    <span className="font-medium text-danger">
                      Confirmar exclusão desta Evolução?
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteKey(null)}
                        className="h-7 text-xs"
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={isDeleting}
                        onClick={() => void confirmDelete(entry)}
                        className="h-7 bg-danger text-white dark:text-zinc-950 hover:opacity-90 text-xs"
                      >
                        {isDeleting ? "Excluindo..." : "Excluir"}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </article>
            );
          })
        )}
      </section>

      {/* Layout limpo de impressão (@media print) em ordem cronológica crescente */}
      <ProntuarioPrintView
        clinic={clinic}
        patient={patient}
        filter={filter}
        entriesAsc={printEntriesAsc}
        generatedAtLabel={generatedAtLabel}
      />
    </div>
  );
}
