"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { requireSession } from "@/lib/auth/guard";
import {
  createPatient,
  inactivatePatient,
  reactivatePatient,
  updatePatient,
} from "@/services/patients";

export type PatientActionState = {
  status: "idle" | "success" | "error";
  message?: string;
};

function extractPatientForm(formData: FormData) {
  return {
    name: String(formData.get("name") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    address: String(formData.get("address") ?? ""),
    notes: String(formData.get("notes") ?? ""),
  };
}

function formatError(error: unknown, fallback: string): string {
  if (error instanceof ZodError) {
    return error.issues[0]?.message ?? "Verifique os dados informados.";
  }
  if (error instanceof Error) {
    return error.message;
  }
  return fallback;
}

export async function createPatientAction(
  _prevState: PatientActionState,
  formData: FormData,
): Promise<PatientActionState> {
  await requireSession("/pacientes/novo");

  let createdId: string;
  try {
    const created = await createPatient(extractPatientForm(formData));
    createdId = created.id;
  } catch (error) {
    return {
      status: "error",
      message: formatError(error, "Não foi possível cadastrar o Paciente."),
    };
  }

  revalidatePath("/pacientes");
  redirect(`/pacientes/${createdId}?tab=cadastro`);
}

export async function updatePatientAction(
  patientId: string,
  _prevState: PatientActionState,
  formData: FormData,
): Promise<PatientActionState> {
  await requireSession(`/pacientes/${patientId}`);

  try {
    await updatePatient(patientId, extractPatientForm(formData));
    revalidatePath("/pacientes");
    revalidatePath(`/pacientes/${patientId}`);
    return {
      status: "success",
      message: "Dados do Paciente atualizados com sucesso.",
    };
  } catch (error) {
    return {
      status: "error",
      message: formatError(error, "Não foi possível atualizar o Paciente."),
    };
  }
}

export async function inactivatePatientAction(
  patientId: string,
): Promise<{ ok: boolean; message?: string }> {
  await requireSession(`/pacientes/${patientId}`);

  try {
    await inactivatePatient(patientId);
    revalidatePath("/pacientes");
    revalidatePath(`/pacientes/${patientId}`);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message: formatError(error, "Não foi possível inativar o Paciente."),
    };
  }
}

export async function reactivatePatientAction(
  patientId: string,
): Promise<{ ok: boolean; message?: string }> {
  await requireSession(`/pacientes/${patientId}`);

  try {
    await reactivatePatient(patientId);
    revalidatePath("/pacientes");
    revalidatePath(`/pacientes/${patientId}`);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message: formatError(error, "Não foi possível reativar o Paciente."),
    };
  }
}
