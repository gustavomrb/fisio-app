"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { requireSession } from "@/lib/auth/guard";
import {
  ConsultationConflictError,
  createConsultation,
  updateConsultationStatus,
  type Consultation,
  type ConsultationConflictItem,
  type CreateConsultationInput,
  type UpdateConsultationStatusInput,
} from "@/services/consultations";
import {
  cancelConsultationSeries,
  createWeeklyRecurrence,
  previewWeeklyRecurrence,
  RecurrenceConflictError,
  rescheduleConsultationSeries,
  updateConsultationSeries,
  type CancelConsultationSeriesInput,
  type CreateWeeklyRecurrenceInput,
  type RecurrencePreviewOccurrence,
  type RecurrencePreviewResult,
  type RescheduleConsultationSeriesInput,
  type UpdateConsultationSeriesInput,
  type WeeklyRecurrenceInput,
} from "@/services/recurrences";

export type ConsultationMutationResult =
  | {
      status: "success";
      consultation: Consultation;
      affectedCount?: number;
      message?: string;
    }
  | {
      status: "conflict";
      conflicts: ConsultationConflictItem[];
      occurrenceConflicts?: RecurrencePreviewOccurrence[];
      message: string;
    }
  | {
      status: "error";
      message: string;
    };

export type RecurrencePreviewActionResult =
  | {
      status: "success";
      preview: RecurrencePreviewResult;
    }
  | {
      status: "error";
      message: string;
    };

export type RecurrenceMutationResult =
  | {
      status: "success";
      recurrenceId: string;
      consultations: Consultation[];
      message: string;
    }
  | {
      status: "conflict";
      conflicts: ConsultationConflictItem[];
      occurrenceConflicts: RecurrencePreviewOccurrence[];
      message: string;
    }
  | {
      status: "error";
      message: string;
    };

function formatActionErrorMessage(
  error: unknown,
  fallback: string,
  zodFallback = "Verifique os dados informados.",
): string {
  if (error instanceof ZodError) {
    return error.issues[0]?.message ?? zodFallback;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return fallback;
}

function handleConsultationError(
  error: unknown,
  fallback: string,
): ConsultationMutationResult {
  if (error instanceof RecurrenceConflictError) {
    return {
      status: "conflict",
      conflicts: error.conflicts,
      occurrenceConflicts: error.occurrenceConflicts,
      message: error.message,
    };
  }
  if (error instanceof ConsultationConflictError) {
    return {
      status: "conflict",
      conflicts: error.conflicts,
      message: error.message,
    };
  }
  return {
    status: "error",
    message: formatActionErrorMessage(error, fallback),
  };
}

function revalidateConsultationPaths(patientId: string) {
  revalidatePath("/", "layout");
  revalidatePath("/agenda");
  revalidatePath(`/pacientes/${patientId}`);
  revalidatePath("/financeiro");
}

export async function createConsultationAction(
  input: CreateConsultationInput,
): Promise<ConsultationMutationResult> {
  await requireSession("/agenda");

  try {
    const consultation = await createConsultation(input);
    revalidateConsultationPaths(consultation.patientId);
    return {
      status: "success",
      consultation,
      affectedCount: 1,
      message: "Consulta agendada com sucesso.",
    };
  } catch (error) {
    return handleConsultationError(error, "Não foi possível agendar a Consulta.");
  }
}

export async function updateConsultationAction(
  id: string,
  input: UpdateConsultationSeriesInput,
): Promise<ConsultationMutationResult> {
  await requireSession("/agenda");

  try {
    const result = await updateConsultationSeries(id, input);
    revalidateConsultationPaths(result.consultation.patientId);
    return {
      status: "success",
      consultation: result.consultation,
      affectedCount: result.affectedCount,
      message:
        result.affectedCount === 0
          ? "Nenhuma Consulta agendada a partir desta data para atualizar."
          : result.affectedCount > 1
            ? `${result.affectedCount} Consultas atualizadas com sucesso.`
            : "Consulta atualizada com sucesso.",
    };
  } catch (error) {
    return handleConsultationError(
      error,
      "Não foi possível atualizar a Consulta.",
    );
  }
}

export async function rescheduleConsultationAction(
  id: string,
  input: RescheduleConsultationSeriesInput,
): Promise<ConsultationMutationResult> {
  await requireSession("/agenda");

  try {
    const result = await rescheduleConsultationSeries(id, input);
    revalidateConsultationPaths(result.consultation.patientId);
    return {
      status: "success",
      consultation: result.consultation,
      affectedCount: result.affectedCount,
      message:
        result.affectedCount === 0
          ? "Nenhuma Consulta agendada a partir desta data para remarcar."
          : result.affectedCount > 1
            ? `${result.affectedCount} Consultas remarcadas com sucesso.`
            : "Consulta remarcada com sucesso.",
    };
  } catch (error) {
    return handleConsultationError(
      error,
      "Não foi possível remarcar a Consulta.",
    );
  }
}

export async function updateConsultationStatusAction(
  id: string,
  input: UpdateConsultationStatusInput,
): Promise<ConsultationMutationResult> {
  await requireSession("/agenda");

  try {
    const consultation = await updateConsultationStatus(id, input);
    revalidateConsultationPaths(consultation.patientId);
    return {
      status: "success",
      consultation,
      affectedCount: 1,
    };
  } catch (error) {
    return handleConsultationError(
      error,
      "Não foi possível atualizar o status da Consulta.",
    );
  }
}

export async function cancelConsultationSeriesAction(
  id: string,
  input: CancelConsultationSeriesInput,
): Promise<ConsultationMutationResult> {
  await requireSession("/agenda");

  try {
    const result = await cancelConsultationSeries(id, input);
    revalidateConsultationPaths(result.consultation.patientId);
    return {
      status: "success",
      consultation: result.consultation,
      affectedCount: result.affectedCount,
      message:
        result.affectedCount === 0
          ? "Nenhuma Consulta agendada a partir desta data para cancelar."
          : result.affectedCount > 1
            ? `${result.affectedCount} Consultas canceladas.`
            : "Consulta cancelada.",
    };
  } catch (error) {
    return handleConsultationError(
      error,
      "Não foi possível cancelar a Consulta.",
    );
  }
}

export async function previewWeeklyRecurrenceAction(
  input: WeeklyRecurrenceInput,
): Promise<RecurrencePreviewActionResult> {
  await requireSession("/agenda");

  try {
    const preview = await previewWeeklyRecurrence(input);
    return { status: "success", preview };
  } catch (error) {
    return {
      status: "error",
      message: formatActionErrorMessage(
        error,
        "Não foi possível gerar a prévia da Recorrência.",
        "Verifique os dados da Recorrência.",
      ),
    };
  }
}

export async function createWeeklyRecurrenceAction(
  input: CreateWeeklyRecurrenceInput,
): Promise<RecurrenceMutationResult> {
  await requireSession("/agenda");

  try {
    const result = await createWeeklyRecurrence(input);
    revalidateConsultationPaths(result.recurrence.patientId);
    return {
      status: "success",
      recurrenceId: result.recurrence.id,
      consultations: result.consultations,
      message: `${result.consultations.length} Consultas agendadas na Recorrência.`,
    };
  } catch (error) {
    if (error instanceof RecurrenceConflictError) {
      return {
        status: "conflict",
        conflicts: error.conflicts,
        occurrenceConflicts: error.occurrenceConflicts,
        message: error.message,
      };
    }
    return {
      status: "error",
      message: formatActionErrorMessage(
        error,
        "Não foi possível criar a Recorrência.",
        "Verifique os dados da Recorrência.",
      ),
    };
  }
}
