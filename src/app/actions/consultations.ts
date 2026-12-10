"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { requireSession } from "@/lib/auth/guard";
import {
  ConsultationConflictError,
  createConsultation,
  rescheduleConsultation,
  updateConsultation,
  updateConsultationStatus,
  type Consultation,
  type ConsultationConflictItem,
  type CreateConsultationInput,
  type RescheduleConsultationInput,
  type UpdateConsultationInput,
  type UpdateConsultationStatusInput,
} from "@/services/consultations";

export type ConsultationMutationResult =
  | {
      status: "success";
      consultation: Consultation;
      message?: string;
    }
  | {
      status: "conflict";
      conflicts: ConsultationConflictItem[];
      message: string;
    }
  | {
      status: "error";
      message: string;
    };

function handleConsultationError(
  error: unknown,
  fallback: string,
): ConsultationMutationResult {
  if (error instanceof ConsultationConflictError) {
    return {
      status: "conflict",
      conflicts: error.conflicts,
      message: error.message,
    };
  }
  if (error instanceof ZodError) {
    return {
      status: "error",
      message: error.issues[0]?.message ?? "Verifique os dados informados.",
    };
  }
  if (error instanceof Error) {
    return {
      status: "error",
      message: error.message,
    };
  }
  return { status: "error", message: fallback };
}

function revalidateConsultationPaths(patientId: string) {
  revalidatePath("/agenda");
  revalidatePath(`/pacientes/${patientId}`);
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
      message: "Consulta agendada com sucesso.",
    };
  } catch (error) {
    return handleConsultationError(error, "Não foi possível agendar a Consulta.");
  }
}

export async function updateConsultationAction(
  id: string,
  input: UpdateConsultationInput,
): Promise<ConsultationMutationResult> {
  await requireSession("/agenda");

  try {
    const consultation = await updateConsultation(id, input);
    revalidateConsultationPaths(consultation.patientId);
    return {
      status: "success",
      consultation,
      message: "Consulta atualizada com sucesso.",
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
  input: RescheduleConsultationInput,
): Promise<ConsultationMutationResult> {
  await requireSession("/agenda");

  try {
    const consultation = await rescheduleConsultation(id, input);
    revalidateConsultationPaths(consultation.patientId);
    return {
      status: "success",
      consultation,
      message: "Consulta remarcada com sucesso.",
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
    };
  } catch (error) {
    return handleConsultationError(
      error,
      "Não foi possível atualizar o status da Consulta.",
    );
  }
}
