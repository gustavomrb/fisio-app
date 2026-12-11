import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { CLINIC_SETTINGS_ID } from "@/db/schema/settings";
import {
  getClinicInitials,
  type ConsultationModality,
  type ConsultationType,
  type ThemePreference,
} from "@/lib/clinic-identity";

export {
  getClinicInitials,
  type ConsultationModality,
  type ConsultationType,
  type ThemePreference,
};

export const MAX_LOGO_DATA_URL_LENGTH = 260_000;
const LOGO_DATA_URL_PATTERN =
  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

const optionalTrimmedText = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .nullable()
    .optional()
    .transform((value) => {
      if (!value) return null;
      return value;
    });

export const themePreferenceSchema = z.enum(["system", "light", "dark"]);

export const logoDataUrlSchema = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((value) => (value ? value : null))
  .refine(
    (value) =>
      value === null ||
      (value.length <= MAX_LOGO_DATA_URL_LENGTH &&
        LOGO_DATA_URL_PATTERN.test(value)),
    {
      message:
        "Logo inválido. Envie uma imagem PNG, JPEG ou WebP redimensionada.",
    },
  );

const durationMinutesSchema = z
  .number()
  .int("A duração deve ser um número inteiro de minutos.")
  .min(5, "A duração mínima é de 5 minutos.")
  .max(480, "A duração máxima é de 480 minutos.");

const priceCentsSchema = z
  .number()
  .int("O valor deve ser um número inteiro em centavos.")
  .min(0, "O valor não pode ser negativo.")
  .max(100_000_000, "Valor acima do limite permitido.");

const defaultPackageConsultationsSchema = z
  .number()
  .int("A quantidade padrão de Consultas do Pacote deve ser um número inteiro.")
  .min(1, "O Pacote padrão deve ter ao menos 1 Consulta.")
  .max(200, "O Pacote padrão pode ter no máximo 200 Consultas.");

export const updateClinicSettingsSchema = z
  .object({
    clinicName: z
      .string()
      .trim()
      .min(1, "Informe o nome do Consultório.")
      .max(120, "O nome do Consultório pode ter no máximo 120 caracteres."),
    clinicAddress: optionalTrimmedText(300),
    professionalName: optionalTrimmedText(120),
    crefito: optionalTrimmedText(60),
    logoDataUrl: logoDataUrlSchema,
    evaluationDurationMinutes: durationMinutesSchema,
    followUpDurationMinutes: durationMinutesSchema,
    evaluationClinicPriceCents: priceCentsSchema,
    evaluationHomePriceCents: priceCentsSchema,
    followUpClinicPriceCents: priceCentsSchema,
    followUpHomePriceCents: priceCentsSchema,
    defaultPackageConsultations: defaultPackageConsultationsSchema.optional(),
    defaultPackagePriceCents: priceCentsSchema.optional(),
    scheduleStartHour: z
      .number()
      .int()
      .min(0, "O horário inicial deve estar entre 00h e 22h.")
      .max(22, "O horário inicial deve estar entre 00h e 22h."),
    scheduleEndHour: z
      .number()
      .int()
      .min(1, "O horário final deve estar entre 01h e 23h.")
      .max(23, "O horário final deve estar entre 01h e 23h."),
    themePreference: themePreferenceSchema.optional(),
  })
  .refine((data) => data.scheduleEndHour > data.scheduleStartHour, {
    message: "O horário final da agenda deve ser maior que o horário inicial.",
    path: ["scheduleEndHour"],
  });

export type UpdateClinicSettingsInput = z.input<
  typeof updateClinicSettingsSchema
>;

export interface ClinicSettings {
  id: string;
  clinicName: string;
  clinicAddress: string | null;
  professionalName: string | null;
  crefito: string | null;
  logoDataUrl: string | null;
  evaluationDurationMinutes: number;
  followUpDurationMinutes: number;
  evaluationClinicPriceCents: number;
  evaluationHomePriceCents: number;
  followUpClinicPriceCents: number;
  followUpHomePriceCents: number;
  defaultPackageConsultations: number;
  defaultPackagePriceCents: number;
  scheduleStartHour: number;
  scheduleEndHour: number;
  themePreference: ThemePreference;
  createdAt: Date;
  updatedAt: Date;
}

function mapRow(
  row: typeof schema.clinicSettings.$inferSelect,
): ClinicSettings {
  const parsedTheme = themePreferenceSchema.safeParse(row.themePreference);
  return {
    ...row,
    themePreference: parsedTheme.success ? parsedTheme.data : "system",
  };
}

export async function getClinicSettings(): Promise<ClinicSettings> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.clinicSettings)
    .where(eq(schema.clinicSettings.id, CLINIC_SETTINGS_ID))
    .limit(1);

  if (existing) {
    return mapRow(existing);
  }

  await db
    .insert(schema.clinicSettings)
    .values({ id: CLINIC_SETTINGS_ID })
    .onConflictDoNothing();

  const [created] = await db
    .select()
    .from(schema.clinicSettings)
    .where(eq(schema.clinicSettings.id, CLINIC_SETTINGS_ID))
    .limit(1);

  if (!created) {
    throw new Error("Não foi possível inicializar as Configurações.");
  }

  return mapRow(created);
}

export async function updateClinicSettings(
  input: UpdateClinicSettingsInput,
): Promise<ClinicSettings> {
  const parsed = updateClinicSettingsSchema.parse(input);
  await getClinicSettings();

  const db = getDb();
  const [updated] = await db
    .update(schema.clinicSettings)
    .set({
      clinicName: parsed.clinicName,
      clinicAddress: parsed.clinicAddress,
      professionalName: parsed.professionalName,
      crefito: parsed.crefito,
      logoDataUrl: parsed.logoDataUrl,
      evaluationDurationMinutes: parsed.evaluationDurationMinutes,
      followUpDurationMinutes: parsed.followUpDurationMinutes,
      evaluationClinicPriceCents: parsed.evaluationClinicPriceCents,
      evaluationHomePriceCents: parsed.evaluationHomePriceCents,
      followUpClinicPriceCents: parsed.followUpClinicPriceCents,
      followUpHomePriceCents: parsed.followUpHomePriceCents,
      ...(parsed.defaultPackageConsultations !== undefined
        ? { defaultPackageConsultations: parsed.defaultPackageConsultations }
        : {}),
      ...(parsed.defaultPackagePriceCents !== undefined
        ? { defaultPackagePriceCents: parsed.defaultPackagePriceCents }
        : {}),
      scheduleStartHour: parsed.scheduleStartHour,
      scheduleEndHour: parsed.scheduleEndHour,
      ...(parsed.themePreference !== undefined
        ? { themePreference: parsed.themePreference }
        : {}),
      updatedAt: new Date(),
    })
    .where(eq(schema.clinicSettings.id, CLINIC_SETTINGS_ID))
    .returning();

  if (!updated) {
    throw new Error("Não foi possível atualizar as Configurações.");
  }

  return mapRow(updated);
}

export async function updateThemePreference(
  theme: ThemePreference,
): Promise<ClinicSettings> {
  const parsedTheme = themePreferenceSchema.parse(theme);
  await getClinicSettings();

  const db = getDb();
  const [updated] = await db
    .update(schema.clinicSettings)
    .set({
      themePreference: parsedTheme,
      updatedAt: new Date(),
    })
    .where(eq(schema.clinicSettings.id, CLINIC_SETTINGS_ID))
    .returning();

  if (!updated) {
    throw new Error("Não foi possível atualizar o tema.");
  }

  return mapRow(updated);
}

export function getDefaultDurationMinutes(
  settings: Pick<
    ClinicSettings,
    "evaluationDurationMinutes" | "followUpDurationMinutes"
  >,
  type: ConsultationType,
): number {
  return type === "avaliacao"
    ? settings.evaluationDurationMinutes
    : settings.followUpDurationMinutes;
}

export function getDefaultPriceCents(
  settings: Pick<
    ClinicSettings,
    | "evaluationClinicPriceCents"
    | "evaluationHomePriceCents"
    | "followUpClinicPriceCents"
    | "followUpHomePriceCents"
  >,
  type: ConsultationType,
  modality: ConsultationModality,
): number {
  if (type === "avaliacao") {
    return modality === "consultorio"
      ? settings.evaluationClinicPriceCents
      : settings.evaluationHomePriceCents;
  }
  return modality === "consultorio"
    ? settings.followUpClinicPriceCents
    : settings.followUpHomePriceCents;
}
