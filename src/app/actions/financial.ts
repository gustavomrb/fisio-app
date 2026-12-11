"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { requireSession } from "@/lib/auth/guard";
import {
  cancelPackage,
  createPackage,
  markChargePaid,
  revertChargeToPending,
  type CancelPackageInput,
  type Charge,
  type CreatePackageInput,
  type MarkChargePaidInput,
  type PatientPackage,
} from "@/services/financial";

export type PackageActionResult =
  | { status: "success"; pkg: PatientPackage; message: string }
  | { status: "error"; message: string };

export type ChargeActionResult =
  | { status: "success"; charge: Charge; message: string }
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

function revalidateFinancialPaths(patientId: string) {
  revalidatePath("/", "layout");
  revalidatePath(`/pacientes/${patientId}`);
  revalidatePath("/agenda");
  revalidatePath("/financeiro");
}

export async function createPackageAction(
  input: CreatePackageInput,
): Promise<PackageActionResult> {
  await requireSession(`/pacientes/${input.patientId}`);

  try {
    const pkg = await createPackage(input);
    revalidateFinancialPaths(pkg.patientId);
    return {
      status: "success",
      pkg,
      message: "Pacote contratado e Cobrança gerada com sucesso.",
    };
  } catch (error) {
    return {
      status: "error",
      message: formatError(error, "Não foi possível contratar o Pacote."),
    };
  }
}

export async function cancelPackageAction(
  id: string,
  input: CancelPackageInput,
): Promise<PackageActionResult> {
  await requireSession("/pacientes");

  try {
    const pkg = await cancelPackage(id, input);
    revalidateFinancialPaths(pkg.patientId);
    return {
      status: "success",
      pkg,
      message: "Pacote cancelado.",
    };
  } catch (error) {
    return {
      status: "error",
      message: formatError(error, "Não foi possível cancelar o Pacote."),
    };
  }
}

export async function markChargePaidAction(
  id: string,
  input?: MarkChargePaidInput,
): Promise<ChargeActionResult> {
  await requireSession("/pacientes");

  try {
    const charge = await markChargePaid(id, input);
    revalidateFinancialPaths(charge.patientId);
    return {
      status: "success",
      charge,
      message: "Cobrança marcada como paga.",
    };
  } catch (error) {
    return {
      status: "error",
      message: formatError(error, "Não foi possível quitar a Cobrança."),
    };
  }
}

export async function revertChargeToPendingAction(
  id: string,
): Promise<ChargeActionResult> {
  await requireSession("/pacientes");

  try {
    const charge = await revertChargeToPending(id);
    revalidateFinancialPaths(charge.patientId);
    return {
      status: "success",
      charge,
      message: "Cobrança revertida para pendente.",
    };
  } catch (error) {
    return {
      status: "error",
      message: formatError(error, "Não foi possível reverter a Cobrança."),
    };
  }
}
