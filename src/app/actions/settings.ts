"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { requireSession } from "@/lib/auth/guard";
import { parseBrlInputToCents } from "@/lib/format";
import {
  themePreferenceSchema,
  updateClinicSettings,
  updateThemePreference,
  type ThemePreference,
} from "@/services/settings";

export type SettingsActionState = {
  status: "idle" | "success" | "error";
  message?: string;
};

function parseIntegerField(raw: FormDataEntryValue | null): number {
  const text = String(raw ?? "").trim();
  if (!/^-?\d+$/.test(text)) {
    return Number.NaN;
  }
  return Number.parseInt(text, 10);
}

export async function updateClinicSettingsAction(
  _prevState: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  await requireSession("/configuracoes");

  const evalClinicCents = parseBrlInputToCents(
    String(formData.get("evaluationClinicPrice") ?? "0"),
  );
  const evalHomeCents = parseBrlInputToCents(
    String(formData.get("evaluationHomePrice") ?? "0"),
  );
  const followUpClinicCents = parseBrlInputToCents(
    String(formData.get("followUpClinicPrice") ?? "0"),
  );
  const followUpHomeCents = parseBrlInputToCents(
    String(formData.get("followUpHomePrice") ?? "0"),
  );
  const defaultPackagePriceCents = parseBrlInputToCents(
    String(formData.get("defaultPackagePrice") ?? "0"),
  );

  if (
    evalClinicCents === null ||
    evalHomeCents === null ||
    followUpClinicCents === null ||
    followUpHomeCents === null ||
    defaultPackagePriceCents === null
  ) {
    return {
      status: "error",
      message:
        "Informe valores válidos em reais (ex.: 150,00) para as Consultas avulsas e Pacote padrão.",
    };
  }

  try {
    await updateClinicSettings({
      clinicName: String(formData.get("clinicName") ?? ""),
      clinicAddress: String(formData.get("clinicAddress") ?? ""),
      professionalName: String(formData.get("professionalName") ?? ""),
      crefito: String(formData.get("crefito") ?? ""),
      logoDataUrl: String(formData.get("logoDataUrl") ?? "") || null,
      evaluationDurationMinutes: parseIntegerField(
        formData.get("evaluationDurationMinutes"),
      ),
      followUpDurationMinutes: parseIntegerField(
        formData.get("followUpDurationMinutes"),
      ),
      evaluationClinicPriceCents: evalClinicCents,
      evaluationHomePriceCents: evalHomeCents,
      followUpClinicPriceCents: followUpClinicCents,
      followUpHomePriceCents: followUpHomeCents,
      defaultPackageConsultations: parseIntegerField(
        formData.get("defaultPackageConsultations"),
      ),
      defaultPackagePriceCents,
      scheduleStartHour: parseIntegerField(formData.get("scheduleStartHour")),
      scheduleEndHour: parseIntegerField(formData.get("scheduleEndHour")),
    });

    revalidatePath("/", "layout");
    revalidatePath("/configuracoes");
    revalidatePath("/pacientes");

    return {
      status: "success",
      message: "Configurações do Consultório salvas com sucesso.",
    };
  } catch (error) {
    if (error instanceof ZodError) {
      return {
        status: "error",
        message: error.issues[0]?.message ?? "Verifique os dados informados.",
      };
    }
    return {
      status: "error",
      message:
        error instanceof Error
          ? error.message
          : "Não foi possível salvar as Configurações.",
    };
  }
}

export async function updateThemePreferenceAction(
  theme: ThemePreference,
): Promise<{ ok: boolean; message?: string }> {
  await requireSession("/configuracoes");

  const parsed = themePreferenceSchema.safeParse(theme);
  if (!parsed.success) {
    return { ok: false, message: "Preferência de tema inválida." };
  }

  await updateThemePreference(parsed.data);
  revalidatePath("/", "layout");
  revalidatePath("/configuracoes");
  return { ok: true };
}
