import crypto from "node:crypto";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  lte,
  notInArray,
  type SQL,
} from "drizzle-orm";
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
  assertPackageCanAllocate,
  createStandaloneChargeIfNeeded,
  isConsultationAllocatingSlot,
  priceCentsSchema,
  recalculatePackageStatus,
  switchConsultationBillingTx,
  syncStandaloneChargeForStatusChange,
  syncStandaloneChargeReferenceDate,
  type ChargeStatus,
} from "@/services/financial";
import {
  getClinicSettings,
  getDefaultDurationMinutes,
  getDefaultPriceCents,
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

const optionalPackageIdSchema = z
  .string()
  .trim()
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
  packageId: optionalPackageIdSchema,
  priceCents: priceCentsSchema.nullable().optional(),
  allowConflict: z.boolean().optional().default(false),
});

export type CreateConsultationInput = z.input<typeof createConsultationSchema>;

export const updateConsultationStatusSchema = z.object({
  status: consultationStatusSchema,
  statusNote: optionalTrimmedText(500),
  noShowWaived: z.boolean().optional(),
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

interface ConsultationSlot {
  scheduledDate: string;
  startTime: string;
  durationMinutes: number;
}

function isBlockingStatus(status: string): boolean {
  return (BLOCKING_STATUSES as string[]).includes(status);
}

function toAbsoluteInterval(slot: ConsultationSlot): {
  start: number;
  end: number;
} {
  const start =
    isoDateToDayNumber(slot.scheduledDate) * 1440 +
    parseTimeToMinutes(slot.startTime);
  return { start, end: start + slot.durationMinutes };
}

function queryConsultationsWithPatient(db: ReturnType<typeof getDb>) {
  return db
    .select({
      consultation: schema.consultations,
      patient: schema.patients,
      charge: schema.charges,
    })
    .from(schema.consultations)
    .innerJoin(
      schema.patients,
      eq(schema.consultations.patientId, schema.patients.id),
    )
    .leftJoin(
      schema.charges,
      eq(schema.charges.consultationId, schema.consultations.id),
    );
}

export async function findConflictingConsultations(
  params: ConsultationSlot & { excludeConsultationId?: string },
): Promise<ConsultationConflictItem[]> {
  const [conflicts] = await findConflictsForSlots([params], {
    excludeConsultationIds: params.excludeConsultationId
      ? [params.excludeConsultationId]
      : undefined,
  });
  return conflicts ?? [];
}

export async function findConflictsForSlots(
  slots: ReadonlyArray<ConsultationSlot>,
  options?: { excludeConsultationIds?: string[] },
): Promise<ConsultationConflictItem[][]> {
  if (slots.length === 0) return [];

  let minDate = slots[0].scheduledDate;
  let maxDate = slots[0].scheduledDate;
  for (const slot of slots) {
    if (slot.scheduledDate < minDate) minDate = slot.scheduledDate;
    if (slot.scheduledDate > maxDate) maxDate = slot.scheduledDate;
  }

  const db = getDb();
  const conditions: SQL[] = [
    gte(schema.consultations.scheduledDate, addDays(minDate, -1)),
    lte(schema.consultations.scheduledDate, addDays(maxDate, 1)),
    inArray(schema.consultations.status, BLOCKING_STATUSES),
  ];
  if (options?.excludeConsultationIds && options.excludeConsultationIds.length > 0) {
    conditions.push(
      notInArray(schema.consultations.id, options.excludeConsultationIds),
    );
  }

  const rows = await queryConsultationsWithPatient(db)
    .where(and(...conditions))
    .orderBy(
      asc(schema.consultations.scheduledDate),
      asc(schema.consultations.startTime),
      asc(schema.consultations.createdAt),
    );

  const existingIntervals = rows.map((row) => ({
    interval: toAbsoluteInterval({
      scheduledDate: row.consultation.scheduledDate,
      startTime: row.consultation.startTime,
      durationMinutes: row.consultation.durationMinutes,
    }),
    item: {
      id: row.consultation.id,
      patientId: row.consultation.patientId,
      patientName: row.patient.name,
      type:
        row.consultation.type === "avaliacao" ? "avaliacao" : "acompanhamento",
      modality:
        row.consultation.modality === "domicilio" ? "domicilio" : "consultorio",
      status:
        row.consultation.status === "realizada" ? "realizada" : "agendada",
      scheduledDate: row.consultation.scheduledDate,
      startTime: row.consultation.startTime,
      endTime: computeEndTime(
        row.consultation.startTime,
        row.consultation.durationMinutes,
      ),
      durationMinutes: row.consultation.durationMinutes,
    } satisfies ConsultationConflictItem,
  }));

  return slots.map((slot) => {
    const target = toAbsoluteInterval(slot);
    const matched: ConsultationConflictItem[] = [];
    for (const existing of existingIntervals) {
      if (
        target.start < existing.interval.end &&
        existing.interval.start < target.end
      ) {
        matched.push(existing.item);
      }
    }
    return matched;
  });
}

async function assertNoConflict(
  slot: ConsultationSlot,
  options: { allowConflict: boolean; excludeConsultationId?: string },
): Promise<void> {
  if (options.allowConflict) return;
  const conflicts = await findConflictingConsultations({
    ...slot,
    excludeConsultationId: options.excludeConsultationId,
  });
  if (conflicts.length > 0) {
    throw new ConsultationConflictError(conflicts);
  }
}

export interface Consultation {
  id: string;
  patientId: string;
  recurrenceId: string | null;
  packageId: string | null;
  priceCents: number | null;
  noShowWaived: boolean;
  chargeId: string | null;
  chargeStatus: ChargeStatus | null;
  chargeAmountCents: number | null;
  financialWarning?: string | null;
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
  charge?: typeof schema.charges.$inferSelect | null;
}

export function mapConsultationRow(
  row: JoinedConsultationRow,
  clinicAddress: string | null,
  financialWarning?: string | null,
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

  const chargeStatus: ChargeStatus | null = row.charge
    ? row.charge.status === "paga"
      ? "paga"
      : row.charge.status === "cancelada"
        ? "cancelada"
        : "pendente"
    : null;

  return {
    id: row.consultation.id,
    patientId: row.consultation.patientId,
    recurrenceId: row.consultation.recurrenceId ?? null,
    packageId: row.consultation.packageId ?? null,
    priceCents: row.consultation.priceCents ?? null,
    noShowWaived: Boolean(row.consultation.noShowWaived),
    chargeId: row.charge?.id ?? null,
    chargeStatus,
    chargeAmountCents: row.charge?.amountCents ?? null,
    ...(financialWarning !== undefined ? { financialWarning } : {}),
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
    queryConsultationsWithPatient(db)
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

  await assertNoConflict(
    {
      scheduledDate: parsed.scheduledDate,
      startTime: parsed.startTime,
      durationMinutes,
    },
    { allowConflict: parsed.allowConflict },
  );

  const packageId = parsed.packageId ?? null;
  const resolvedPriceCents = packageId
    ? null
    : parsed.priceCents !== undefined && parsed.priceCents !== null
      ? parsed.priceCents
      : getDefaultPriceCents(settings, parsed.type, parsed.modality);

  const created = await db.transaction(async (tx) => {
    if (packageId) {
      await assertPackageCanAllocate(tx, {
        packageId,
        patientId: patient.id,
        slotsNeeded: 1,
      });
    }

    const [inserted] = await tx
      .insert(schema.consultations)
      .values({
        id: crypto.randomUUID(),
        patientId: patient.id,
        packageId,
        priceCents: resolvedPriceCents,
        noShowWaived: false,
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

    if (!inserted) {
      throw new Error("Não foi possível agendar a Consulta.");
    }

    if (!packageId && resolvedPriceCents && resolvedPriceCents > 0) {
      await createStandaloneChargeIfNeeded(tx, {
        patientId: patient.id,
        consultationId: inserted.id,
        type: parsed.type,
        modality: parsed.modality,
        priceCents: resolvedPriceCents,
        referenceDate: parsed.scheduledDate,
      });
    }

    return inserted;
  });

  const found = await getConsultationById(created.id);
  if (!found) {
    throw new Error("Não foi possível agendar a Consulta.");
  }
  return found;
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
  const nextNoShowWaived =
    parsed.status === "falta" ? (parsed.noShowWaived ?? false) : false;

  const { financialWarning } = await db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(schema.consultations)
      .where(eq(schema.consultations.id, id))
      .limit(1);

    if (!current) {
      throw new Error("Consulta não encontrada.");
    }

    const wasAllocating = isConsultationAllocatingSlot({
      status: current.status,
      noShowWaived: current.noShowWaived,
    });
    const willAllocate = isConsultationAllocatingSlot({
      status: parsed.status,
      noShowWaived: nextNoShowWaived,
    });

    if (current.packageId && !wasAllocating && willAllocate) {
      await assertPackageCanAllocate(tx, {
        packageId: current.packageId,
        patientId: current.patientId,
        slotsNeeded: 1,
        excludeConsultationIds: [current.id],
      });
    }

    await tx
      .update(schema.consultations)
      .set({
        status: parsed.status,
        statusNote,
        noShowWaived: nextNoShowWaived,
        updatedAt: new Date(),
      })
      .where(eq(schema.consultations.id, id));

    if (current.packageId) {
      await recalculatePackageStatus(tx, current.packageId);
      return { financialWarning: null };
    }

    return syncStandaloneChargeForStatusChange(tx, {
      consultation: {
        id: current.id,
        patientId: current.patientId,
        type:
          current.type === "avaliacao" ? "avaliacao" : "acompanhamento",
        modality:
          current.modality === "domicilio" ? "domicilio" : "consultorio",
        scheduledDate: current.scheduledDate,
        packageId: current.packageId,
        priceCents: current.priceCents,
      },
      nextStatus: parsed.status,
      nextNoShowWaived,
    });
  });

  const found = await getConsultationById(id);
  if (!found) {
    throw new Error("Consulta não encontrada.");
  }
  return financialWarning ? { ...found, financialWarning } : found;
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

  if (isBlockingStatus(current.status)) {
    await assertNoConflict(
      {
        scheduledDate: parsed.scheduledDate,
        startTime: parsed.startTime,
        durationMinutes: parsed.durationMinutes,
      },
      { allowConflict: parsed.allowConflict, excludeConsultationId: id },
    );
  }

  const addressOverride =
    parsed.modality === "domicilio" ? parsed.addressOverride : null;

  const hasExplicitPackage = input.packageId !== undefined;
  const nextPackageId = hasExplicitPackage
    ? (parsed.packageId ?? null)
    : current.packageId;

  const nextPriceCents = nextPackageId
    ? null
    : parsed.priceCents !== undefined && parsed.priceCents !== null
      ? parsed.priceCents
      : current.packageId
        ? getDefaultPriceCents(settings, parsed.type, parsed.modality)
        : (current.priceCents ??
          getDefaultPriceCents(settings, parsed.type, parsed.modality));

  await db.transaction(async (tx) => {
    const billing = await switchConsultationBillingTx(tx, {
      consultation: {
        id: current.id,
        patientId: current.patientId,
        status: current.status,
        noShowWaived: current.noShowWaived,
        packageId: current.packageId,
        priceCents: current.priceCents,
      },
      nextPatientId: patient.id,
      nextPackageId,
      nextPriceCents,
      nextType: parsed.type,
      nextModality: parsed.modality,
      nextScheduledDate: parsed.scheduledDate,
    });

    const [updated] = await tx
      .update(schema.consultations)
      .set({
        patientId: patient.id,
        packageId: billing.packageId,
        priceCents: billing.priceCents,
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

    if (current.packageId && current.packageId !== billing.packageId) {
      await recalculatePackageStatus(tx, current.packageId);
    }
    if (billing.packageId) {
      await recalculatePackageStatus(tx, billing.packageId);
    }
  });

  const found = await getConsultationById(id);
  if (!found) {
    throw new Error("Não foi possível atualizar a Consulta.");
  }
  return found;
}

export async function rescheduleConsultation(
  id: string,
  input: RescheduleConsultationInput,
): Promise<Consultation> {
  const parsed = rescheduleConsultationSchema.parse(input);
  const db = getDb();

  const existingRows = await queryConsultationsWithPatient(db)
    .where(eq(schema.consultations.id, id))
    .limit(1);

  const existing = existingRows[0];
  if (!existing) {
    throw new Error("Consulta não encontrada.");
  }

  const nextDuration =
    parsed.durationMinutes ?? existing.consultation.durationMinutes;

  if (isBlockingStatus(existing.consultation.status)) {
    await assertNoConflict(
      {
        scheduledDate: parsed.scheduledDate,
        startTime: parsed.startTime,
        durationMinutes: nextDuration,
      },
      { allowConflict: parsed.allowConflict, excludeConsultationId: id },
    );
  }

  await db.transaction(async (tx) => {
    const [updated] = await tx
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

    await syncStandaloneChargeReferenceDate(tx, id, parsed.scheduledDate);
  });

  const found = await getConsultationById(id);
  if (!found) {
    throw new Error("Não foi possível remarcar a Consulta.");
  }
  return found;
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
    queryConsultationsWithPatient(db)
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
    queryConsultationsWithPatient(db)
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
