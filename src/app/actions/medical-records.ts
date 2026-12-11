"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { requireSession } from "@/lib/auth/guard";
import {
  createAssessment,
  createEvolution,
  deleteAssessment,
  deleteEvolution,
  updateAssessment,
  updateEvolution,
  type ClinicalAssessment,
  type ClinicalEvolution,
  type CreateAssessmentInput,
  type CreateEvolutionInput,
  type UpdateAssessmentInput,
  type UpdateEvolutionInput,
} from "@/services/medical-records";

export type AssessmentActionResult =
  | { status: "success"; assessment: ClinicalAssessment; message: string }
  | { status: "error"; message: string };

export type EvolutionActionResult =
  | { status: "success"; evolution: ClinicalEvolution; message: string }
  | { status: "error"; message: string };

export type DeleteClinicalRecordResult =
  | { status: "success"; id: string; message: string }
  | { status: "error"; message: string };

function formatError(error: unknown, fallback: string): string {
  if (error instanceof ZodError) {
    return error.issues[0]?.message ?? "Verifique os dados informados.";
  }
  if (error instanceof Error) {
    return error.message;
  }
  return fallback;
}

function revalidateClinicalPaths(patientId: string) {
  revalidatePath("/", "layout");
  revalidatePath(`/pacientes/${patientId}`);
  revalidatePath("/agenda");
}

export async function createAssessmentAction(
  input: CreateAssessmentInput,
): Promise<AssessmentActionResult> {
  await requireSession(`/pacientes/${input.patientId}`);

  try {
    const assessment = await createAssessment(input);
    revalidateClinicalPaths(assessment.patientId);
    return {
      status: "success",
      assessment,
      message: "Avaliação registrada no Prontuário.",
    };
  } catch (error) {
    return {
      status: "error",
      message: formatError(error, "Não foi possível registrar a Avaliação."),
    };
  }
}

export async function updateAssessmentAction(
  id: string,
  input: UpdateAssessmentInput,
): Promise<AssessmentActionResult> {
  await requireSession("/pacientes");

  try {
    const assessment = await updateAssessment(id, input);
    revalidateClinicalPaths(assessment.patientId);
    return {
      status: "success",
      assessment,
      message: "Avaliação atualizada.",
    };
  } catch (error) {
    return {
      status: "error",
      message: formatError(error, "Não foi possível atualizar a Avaliação."),
    };
  }
}

export async function deleteAssessmentAction(
  id: string,
): Promise<DeleteClinicalRecordResult> {
  await requireSession("/pacientes");

  try {
    const deleted = await deleteAssessment(id);
    revalidateClinicalPaths(deleted.patientId);
    return {
      status: "success",
      id: deleted.id,
      message: "Avaliação excluída do Prontuário.",
    };
  } catch (error) {
    return {
      status: "error",
      message: formatError(error, "Não foi possível excluir a Avaliação."),
    };
  }
}

export async function createEvolutionAction(
  input: CreateEvolutionInput,
): Promise<EvolutionActionResult> {
  await requireSession("/pacientes");

  try {
    const evolution = await createEvolution(input);
    revalidateClinicalPaths(evolution.patientId);
    return {
      status: "success",
      evolution,
      message: "Evolução registrada no Prontuário.",
    };
  } catch (error) {
    return {
      status: "error",
      message: formatError(error, "Não foi possível registrar a Evolução."),
    };
  }
}

export async function updateEvolutionAction(
  id: string,
  input: UpdateEvolutionInput,
): Promise<EvolutionActionResult> {
  await requireSession("/pacientes");

  try {
    const evolution = await updateEvolution(id, input);
    revalidateClinicalPaths(evolution.patientId);
    return {
      status: "success",
      evolution,
      message: "Evolução atualizada.",
    };
  } catch (error) {
    return {
      status: "error",
      message: formatError(error, "Não foi possível atualizar a Evolução."),
    };
  }
}

export async function deleteEvolutionAction(
  id: string,
): Promise<DeleteClinicalRecordResult> {
  await requireSession("/pacientes");

  try {
    const deleted = await deleteEvolution(id);
    revalidateClinicalPaths(deleted.patientId);
    return {
      status: "success",
      id: deleted.id,
      message: "Evolução excluída do Prontuário.",
    };
  } catch (error) {
    return {
      status: "error",
      message: formatError(error, "Não foi possível excluir a Evolução."),
    };
  }
}
