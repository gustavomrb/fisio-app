import crypto from "node:crypto";
import { and, asc, desc, eq, gte, inArray, lte, ne, type SQL } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import type {
  ConsultationModality,
  ConsultationType,
} from "@/lib/clinic-identity";
import {
  addDays,
  computeEndTime,
  isoDateToDayNumber,
  isValidIsoDate,
  parseTimeToMinutes,
  TIME_24H_PATTERN,
} from "@/lib/schedule";
import {
  getClinicSettings,
  getDefaultDurationMinutes,
} from "@/services/settings";

export type ConsultationStatus =
  | "agendada"
  | "realizada"
  | "cancelada"
  | "falta";

export const consultationTypeSchema = z.enum(["avaliacao", "acompanhamento"]);
export const consultationModalitySchema = z.enum(["consultorio", "domicilio"]);
export const consultationStatusSchema = z.enum([
  "agendada",
  "realizada",
  "cancelada",
  "falta",
]);

export const isoDateSchema = z
  .string()
  .trim()
  .refine((val) => isValidIsoDate(val), {
    message: "Informe uma data válida no formato AAAA-MM-DD.",
  });

export const startTimeSchema = z
  .string()
  .trim()
  .regex(TIME_24H_PATTERN, "Informe um horário válido no formato HH:MM.");

export const durationMinutesSchema = z
  .number()
  .int("A duração deve ser um número inteiro de minutos.")
  .min(5, "A duração mínima é de 5 minutos.")
  .max(480, "A duração máxima é de 480 minutos.");

const optionalTrimmedText = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null));

export const createConsultationSchema = z.object({
  patientId: z.string().trim().min(1, "Selecione um Paciente."),
  type: consultationTypeSchema,
  modality: consultationModalitySchema,
  scheduledDate: isoDateSchema,
  startTime: startTimeSchema,
  durationMinutes: durationMinutesSchema.optional(),
  addressOverride: optionalTrimmedText(300),
  allowConflict: z.boolean().optional().default(false),
});

export type CreateConsultationInput = z.input<typeof createConsultationSchema>;

export const updateConsultationStatusSchema = z.object({
  status: consultationStatusSchema,
  statusNote: optionalTrimmedText(500),
});

export type UpdateConsultationStatusInput = z.input<
  typeof updateConsultationStatusSchema
>;

export const updateConsultationSchema = createConsultationSchema.extend({
  durationMinutes: durationMinutesSchema,
});

export type UpdateConsultationInput = z.input<typeof updateConsultationSchema>;

export const rescheduleConsultationSchema = z.object({
  scheduledDate: isoDateSchema,
  startTime: startTimeSchema,
  durationMinutes: durationMinutesSchema.optional(),
  allowConflict: z.boolean().optional().default(false),
});

export type RescheduleConsultationInput = z.input<
  typeof rescheduleConsultationSchema
>;

export interface ConsultationConflictItem {
  id: string;
  patientId: string;
  patientName: string;
  type: ConsultationType;
  modality: ConsultationModality;
  status: ConsultationStatus;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
}

export class ConsultationConflictError extends Error {
  readonly code = "CONSULTATION_CONFLICT";
  readonly conflicts: ConsultationConflictItem[];

  constructor(conflicts: ConsultationConflictItem[]) {
    super(
      conflicts.length === 1
        ? `Conflito de horário com a Consulta de ${conflicts[0].patientName} (${conflicts[0].startTime}–${conflicts[0].endTime}).`
        : `Conflito de horário com ${conflicts.length} Consultas já agendadas/realizadas.`,
    );
    this.name = "ConsultationConflictError";
    this.conflicts = conflicts;
  }
}

const BLOCKING_STATUSES: ConsultationStatus[] = ["agendada", "realizada"];

function toAbsoluteInterval(
  scheduledDate: string,
  startTime: string,
  durationMinutes: number,
): { start: number; end: number } {
  const start =
    isoDateToDayNumber(scheduledDate) * 1440 + parseTimeToMinutes(startTime);
  return { start, end: start + durationMinutes };
}

export async function findConflictingConsultations(params: {
  scheduledDate: string;
  startTime: string;
  durationMinutes: number;
  excludeConsultationId?: string;
}): Promise<ConsultationConflictItem[]> {
  const db = getDb();
  const candidateDates = [
    addDays(params.scheduledDate, -1),
    params.scheduledDate,
    addDays(params.scheduledDate, 1),
  ];

  const conditions: SQL[] = [
    inArray(schema.consultations.scheduledDate, candidateDates),
    inArray(schema.consultations.status, BLOCKING_STATUSES),
  ];
  if (params.excludeConsultationId) {
    conditions.push(ne(schema.consultations.id, params.excludeConsultationId));
  }

  const rows = await db
    .select({
      consultation: schema.consultations,
      patient: schema.patients,
    })
    .from(schema.consultations)
    .innerJoin(
      schema.patients,
      eq(schema.consultations.patientId, schema.patients.id),
    )
    .where(and(...conditions))
    .orderBy(
      asc(schema.consultations.scheduledDate),
      asc(schema.consultations.startTime),
      asc(schema.consultations.createdAt),
    );

  const target = toAbsoluteInterval(
    params.scheduledDate,
    params.startTime,
    params.durationMinutes,
  );

  const conflicts: ConsultationConflictItem[] = [];
  for (const row of rows) {
    const existing = toAbsoluteInterval(
      row.consultation.scheduledDate,
      row.consultation.startTime,
      row.consultation.durationMinutes,
    );
    if (target.start < existing.end && existing.start < target.end) {
      conflicts.push({
        id: row.consultation.id,
        patientId: row.consultation.patientId,
        patientName: row.patient.name,
        type:
          row.consultation.type === "avaliacao"
            ? "avaliacao"
            : "acompanhamento",
        modality:
          row.consultation.modality === "domicilio"
            ? "domicilio"
            : "consultorio",
        status:
          row.consultation.status === "realizada" ? "realizada" : "agendada",
        scheduledDate: row.consultation.scheduledDate,
        startTime: row.consultation.startTime,
        endTime: computeEndTime(
          row.consultation.startTime,
          row.consultation.durationMinutes,
        ),
        durationMinutes: row.consultation.durationMinutes,
      });
    }
  }

  return conflicts;
}

export interface Consultation {
  id: string;
  patientId: string;
  patientName: string;
  patientPhone: string | null;
  patientAddress: string | null;
  patientStatus: "ativo" | "inativo";
  type: ConsultationType;
  modality: ConsultationModality;
  status: ConsultationStatus;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  addressOverride: string | null;
  effectiveAddress: string | null;
  statusNote: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface JoinedConsultationRow {
  consultation: typeof schema.consultations.$inferSelect;
  patient: typeof schema.patients.$inferSelect;
}

function mapConsultationRow(
  row: JoinedConsultationRow,
  clinicAddress: string | null,
): Consultation {
  const type =
    row.consultation.type === "avaliacao" ? "avaliacao" : "acompanhamento";
  const modality =
    row.consultation.modality === "domicilio" ? "domicilio" : "consultorio";
  const parsedStatus = consultationStatusSchema.safeParse(
    row.consultation.status,
  );
  const status: ConsultationStatus = parsedStatus.success
    ? parsedStatus.data
    : "agendada";

  const addressOverride =
    modality === "domicilio" ? row.consultation.addressOverride : null;
  const effectiveAddress =
    modality === "consultorio"
      ? clinicAddress
      : (addressOverride ?? row.patient.address ?? null);

  return {
    id: row.consultation.id,
    patientId: row.consultation.patientId,
    patientName: row.patient.name,
    patientPhone: row.patient.phone,
    patientAddress: row.patient.address,
    patientStatus: row.patient.status === "inativo" ? "inativo" : "ativo",
    type,
    modality,
    status,
    scheduledDate: row.consultation.scheduledDate,
    startTime: row.consultation.startTime,
    endTime: computeEndTime(
      row.consultation.startTime,
      row.consultation.durationMinutes,
    ),
    durationMinutes: row.consultation.durationMinutes,
    addressOverride,
    effectiveAddress,
    statusNote: row.consultation.statusNote,
    createdAt: row.consultation.createdAt,
    updatedAt: row.consultation.updatedAt,
  };
}

export async function getConsultationById(
  id: string,
): Promise<Consultation | null> {
  const trimmedId = id.trim();
  if (!trimmedId) return null;

  const db = getDb();
  const [settings, rows] = await Promise.all([
    getClinicSettings(),
    db
      .select({
        consultation: schema.consultations,
        patient: schema.patients,
      })
      .from(schema.consultations)
      .innerJoin(
        schema.patients,
        eq(schema.consultations.patientId, schema.patients.id),
      )
      .where(eq(schema.consultations.id, trimmedId))
      .limit(1),
  ]);

  const found = rows[0];
  return found ? mapConsultationRow(found, settings.clinicAddress) : null;
}

export async function createConsultation(
  input: CreateConsultationInput,
): Promise<Consultation> {
  const parsed = createConsultationSchema.parse(input);
  const db = getDb();

  const [settings, patientRows] = await Promise.all([
    getClinicSettings(),
    db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, parsed.patientId))
      .limit(1),
  ]);

  const patient = patientRows[0];
  if (!patient) {
    throw new Error("Paciente não encontrado.");
  }

  const durationMinutes =
    parsed.durationMinutes ?? getDefaultDurationMinutes(settings, parsed.type);
  const addressOverride =
    parsed.modality === "domicilio" ? parsed.addressOverride : null;

  if (!parsed.allowConflict) {
    const conflicts = await findConflictingConsultations({
      scheduledDate: parsed.scheduledDate,
      startTime: parsed.startTime,
      durationMinutes,
    });
    if (conflicts.length > 0) {
      throw new ConsultationConflictError(conflicts);
    }
  }

  const [created] = await db
    .insert(schema.consultations)
    .values({
      id: crypto.randomUUID(),
      patientId: patient.id,
      type: parsed.type,
      modality: parsed.modality,
      status: "agendada",
      scheduledDate: parsed.scheduledDate,
      startTime: parsed.startTime,
      durationMinutes,
      addressOverride,
      statusNote: null,
    })
    .returning();

  if (!created) {
    throw new Error("Não foi possível agendar a Consulta.");
  }

  return mapConsultationRow(
    { consultation: created, patient },
    settings.clinicAddress,
  );
}

export async function updateConsultationStatus(
  id: string,
  input: UpdateConsultationStatusInput,
): Promise<Consultation> {
  const parsed = updateConsultationStatusSchema.parse(input);
  const db = getDb();

  const statusNote =
    parsed.status === "cancelada" || parsed.status === "falta"
      ? parsed.statusNote
      : null;

  const [updated] = await db
    .update(schema.consultations)
    .set({
      status: parsed.status,
      statusNote,
      updatedAt: new Date(),
    })
    .where(eq(schema.consultations.id, id))
    .returning();

  if (!updated) {
    throw new Error("Consulta não encontrada.");
  }

  const found = await getConsultationById(updated.id);
  if (!found) {
    throw new Error("Consulta não encontrada.");
  }
  return found;
}

export async function updateConsultation(
  id: string,
  input: UpdateConsultationInput,
): Promise<Consultation> {
  const parsed = updateConsultationSchema.parse(input);
  const db = getDb();

  const [existing, patientRows, settings] = await Promise.all([
    db
      .select()
      .from(schema.consultations)
      .where(eq(schema.consultations.id, id))
      .limit(1),
    db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, parsed.patientId))
      .limit(1),
    getClinicSettings(),
  ]);

  const current = existing[0];
  if (!current) {
    throw new Error("Consulta não encontrada.");
  }

  const patient = patientRows[0];
  if (!patient) {
    throw new Error("Paciente não encontrado.");
  }

  const isBlockingStatus =
    current.status === "agendada" || current.status === "realizada";

  if (isBlockingStatus && !parsed.allowConflict) {
    const conflicts = await findConflictingConsultations({
      scheduledDate: parsed.scheduledDate,
      startTime: parsed.startTime,
      durationMinutes: parsed.durationMinutes,
      excludeConsultationId: id,
    });
    if (conflicts.length > 0) {
      throw new ConsultationConflictError(conflicts);
    }
  }

  const addressOverride =
    parsed.modality === "domicilio" ? parsed.addressOverride : null;

  const [updated] = await db
    .update(schema.consultations)
    .set({
      patientId: patient.id,
      type: parsed.type,
      modality: parsed.modality,
      scheduledDate: parsed.scheduledDate,
      startTime: parsed.startTime,
      durationMinutes: parsed.durationMinutes,
      addressOverride,
      updatedAt: new Date(),
    })
    .where(eq(schema.consultations.id, id))
    .returning();

  if (!updated) {
    throw new Error("Não foi possível atualizar a Consulta.");
  }

  return mapConsultationRow(
    { consultation: updated, patient },
    settings.clinicAddress,
  );
}

export async function rescheduleConsultation(
  id: string,
  input: RescheduleConsultationInput,
): Promise<Consultation> {
  const parsed = rescheduleConsultationSchema.parse(input);
  const db = getDb();

  const [existingRows, settings] = await Promise.all([
    db
      .select({
        consultation: schema.consultations,
        patient: schema.patients,
      })
      .from(schema.consultations)
      .innerJoin(
        schema.patients,
        eq(schema.consultations.patientId, schema.patients.id),
      )
      .where(eq(schema.consultations.id, id))
      .limit(1),
    getClinicSettings(),
  ]);

  const existing = existingRows[0];
  if (!existing) {
    throw new Error("Consulta não encontrada.");
  }

  const nextDuration =
    parsed.durationMinutes ?? existing.consultation.durationMinutes;
  const isBlockingStatus =
    existing.consultation.status === "agendada" ||
    existing.consultation.status === "realizada";

  if (isBlockingStatus && !parsed.allowConflict) {
    const conflicts = await findConflictingConsultations({
      scheduledDate: parsed.scheduledDate,
      startTime: parsed.startTime,
      durationMinutes: nextDuration,
      excludeConsultationId: id,
    });
    if (conflicts.length > 0) {
      throw new ConsultationConflictError(conflicts);
    }
  }

  const [updated] = await db
    .update(schema.consultations)
    .set({
      scheduledDate: parsed.scheduledDate,
      startTime: parsed.startTime,
      durationMinutes: nextDuration,
      updatedAt: new Date(),
    })
    .where(eq(schema.consultations.id, id))
    .returning();

  if (!updated) {
    throw new Error("Não foi possível remarcar a Consulta.");
  }

  return mapConsultationRow(
    { consultation: updated, patient: existing.patient },
    settings.clinicAddress,
  );
}

export interface ListConsultationsByDateRangeInput {
  startDate: string;
  endDate: string;
  modality?: ConsultationModality;
}

export async function listConsultationsByDateRange(
  input: ListConsultationsByDateRangeInput,
): Promise<Consultation[]> {
  const startDate = isoDateSchema.parse(input.startDate);
  const endDate = isoDateSchema.parse(input.endDate);
  const modality = input.modality
    ? consultationModalitySchema.parse(input.modality)
    : undefined;

  const db = getDb();
  const conditions: SQL[] = [
    gte(schema.consultations.scheduledDate, startDate),
    lte(schema.consultations.scheduledDate, endDate),
  ];
  if (modality) {
    conditions.push(eq(schema.consultations.modality, modality));
  }

  const [settings, rows] = await Promise.all([
    getClinicSettings(),
    db
      .select({
        consultation: schema.consultations,
        patient: schema.patients,
      })
      .from(schema.consultations)
      .innerJoin(
        schema.patients,
        eq(schema.consultations.patientId, schema.patients.id),
      )
      .where(and(...conditions))
      .orderBy(
        asc(schema.consultations.scheduledDate),
        asc(schema.consultations.startTime),
        asc(schema.consultations.createdAt),
      ),
  ]);

  return rows.map((row) => mapConsultationRow(row, settings.clinicAddress));
}

export interface PatientConsultationsResult {
  consultations: Consultation[];
  habitualModality: ConsultationModality | null;
  counts: {
    total: number;
    agendada: number;
    realizada: number;
    falta: number;
    cancelada: number;
  };
}

function computeHabitualModality(
  consultations: Consultation[],
): ConsultationModality | null {
  if (consultations.length === 0) return null;

  const nonCancelled = consultations.filter((c) => c.status !== "cancelada");
  const sample = nonCancelled.length > 0 ? nonCancelled : consultations;

  let consultorioCount = 0;
  let domicilioCount = 0;
  for (const item of sample) {
    if (item.modality === "domicilio") domicilioCount++;
    else consultorioCount++;
  }

  if (domicilioCount > consultorioCount) return "domicilio";
  if (consultorioCount > domicilioCount) return "consultorio";
  // Tie-breaker: most recent consultation (sample is already ordered newest-first)
  return sample[0]?.modality ?? null;
}

export async function listConsultationsByPatient(
  patientId: string,
): Promise<PatientConsultationsResult> {
  const trimmedId = patientId.trim();
  if (!trimmedId) {
    return {
      consultations: [],
      habitualModality: null,
      counts: { total: 0, agendada: 0, realizada: 0, falta: 0, cancelada: 0 },
    };
  }

  const db = getDb();
  const [settings, rows] = await Promise.all([
    getClinicSettings(),
    db
      .select({
        consultation: schema.consultations,
        patient: schema.patients,
      })
      .from(schema.consultations)
      .innerJoin(
        schema.patients,
        eq(schema.consultations.patientId, schema.patients.id),
      )
      .where(eq(schema.consultations.patientId, trimmedId))
      .orderBy(
        desc(schema.consultations.scheduledDate),
        desc(schema.consultations.startTime),
        desc(schema.consultations.createdAt),
      ),
  ]);

  const mapped = rows.map((row) =>
    mapConsultationRow(row, settings.clinicAddress),
  );

  const counts = {
    total: mapped.length,
    agendada: 0,
    realizada: 0,
    falta: 0,
    cancelada: 0,
  };
  for (const item of mapped) {
    counts[item.status]++;
  }

  return {
    consultations: mapped,
    habitualModality: computeHabitualModality(mapped),
    counts,
  };
}
