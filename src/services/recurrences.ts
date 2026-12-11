import crypto from "node:crypto";
import { and, asc, eq, gt, gte, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import type { RecurrenceWeekdayRuleRecord } from "@/db/schema/consultations";
import type {
  ConsultationModality,
  ConsultationType,
} from "@/lib/clinic-identity";
import {
  addDays,
  computeEndTime,
  dayNumberToIsoDate,
  getWeekdayIndexMondayFirst,
  isoDateToDayNumber,
} from "@/lib/schedule";
import {
  consultationModalitySchema,
  consultationTypeSchema,
  durationMinutesSchema,
  findConflictsForSlots,
  getConsultationById,
  isoDateSchema,
  rescheduleConsultation,
  rescheduleConsultationSchema,
  startTimeSchema,
  updateConsultation,
  updateConsultationSchema,
  updateConsultationStatus,
  type Consultation,
  type ConsultationConflictItem,
} from "@/services/consultations";
import { getClinicSettings } from "@/services/settings";

export const MAX_RECURRENCE_OCCURRENCES = 120;

export type RecurrenceEndType = "count" | "until";
export type RecurrenceScope = "single" | "this_and_following";

export const recurrenceWeekdayRuleSchema = z.object({
  weekday: z
    .number()
    .int()
    .min(0, "Dia da semana inválido.")
    .max(6, "Dia da semana inválido."),
  startTime: startTimeSchema,
  durationMinutes: durationMinutesSchema,
});

export type RecurrenceWeekdayRule = z.infer<typeof recurrenceWeekdayRuleSchema>;

const optionalTrimmedText = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null));

const baseWeeklyRecurrenceSchema = z.object({
  patientId: z.string().trim().min(1, "Selecione um Paciente."),
  type: consultationTypeSchema,
  modality: consultationModalitySchema,
  addressOverride: optionalTrimmedText(300),
  startDate: isoDateSchema,
  endType: z.enum(["count", "until"]),
  occurrenceCount: z
    .number()
    .int("Informe um número inteiro de Consultas.")
    .min(1, "Informe ao menos 1 Consulta.")
    .max(
      MAX_RECURRENCE_OCCURRENCES,
      `O limite máximo por Recorrência é de ${MAX_RECURRENCE_OCCURRENCES} Consultas.`,
    )
    .optional(),
  endDate: isoDateSchema.optional(),
  weekdayRules: z
    .array(recurrenceWeekdayRuleSchema)
    .min(1, "Selecione ao menos um dia da semana.")
    .max(7, "Selecione no máximo 7 dias da semana."),
});

export const weeklyRecurrenceInputSchema = baseWeeklyRecurrenceSchema.superRefine(
  (data, ctx) => {
    const seenWeekdays = new Set<number>();
    for (const rule of data.weekdayRules) {
      if (seenWeekdays.has(rule.weekday)) {
        ctx.addIssue({
          code: "custom",
          path: ["weekdayRules"],
          message: "Cada dia da semana pode ser configurado apenas uma vez.",
        });
        break;
      }
      seenWeekdays.add(rule.weekday);
    }

    if (data.endType === "count") {
      if (data.occurrenceCount === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["occurrenceCount"],
          message: "Informe a quantidade de Consultas da Recorrência.",
        });
      }
    } else {
      if (!data.endDate) {
        ctx.addIssue({
          code: "custom",
          path: ["endDate"],
          message: "Informe a data final da Recorrência.",
        });
      } else if (data.endDate < data.startDate) {
        ctx.addIssue({
          code: "custom",
          path: ["endDate"],
          message:
            "A data final deve ser igual ou posterior à data de início.",
        });
      }
    }
  },
);

export const createWeeklyRecurrenceSchema =
  weeklyRecurrenceInputSchema.and(
    z.object({
      allowConflict: z.boolean().optional().default(false),
    }),
  );

export type WeeklyRecurrenceInput = z.input<typeof weeklyRecurrenceInputSchema>;
export type CreateWeeklyRecurrenceInput = z.input<
  typeof createWeeklyRecurrenceSchema
>;

export interface RecurrenceRecord {
  id: string;
  patientId: string;
  type: ConsultationType;
  modality: ConsultationModality;
  addressOverride: string | null;
  startDate: string;
  endType: RecurrenceEndType;
  occurrenceCount: number | null;
  endDate: string | null;
  weekdayRules: RecurrenceWeekdayRuleRecord[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateWeeklyRecurrenceResult {
  recurrence: RecurrenceRecord;
  consultations: Consultation[];
}

export interface MaterializedOccurrenceSlot {
  scheduledDate: string;
  weekday: number;
  startTime: string;
  endTime: string;
  durationMinutes: number;
}

export interface RecurrencePreviewOccurrence extends MaterializedOccurrenceSlot {
  conflicts: ConsultationConflictItem[];
}

export interface RecurrencePreviewResult {
  occurrences: RecurrencePreviewOccurrence[];
  totalOccurrences: number;
  conflictOccurrenceCount: number;
}

export class RecurrenceConflictError extends Error {
  readonly code = "RECURRENCE_CONFLICT";
  readonly occurrenceConflicts: RecurrencePreviewOccurrence[];
  readonly conflicts: ConsultationConflictItem[];

  constructor(occurrenceConflicts: RecurrencePreviewOccurrence[]) {
    super(
      occurrenceConflicts.length === 1
        ? `Conflito de horário em 1 data da Recorrência (${occurrenceConflicts[0].scheduledDate} às ${occurrenceConflicts[0].startTime}).`
        : `Conflito de horário em ${occurrenceConflicts.length} datas da Recorrência.`,
    );
    this.name = "RecurrenceConflictError";
    this.occurrenceConflicts = occurrenceConflicts;
    const seen = new Set<string>();
    const flattened: ConsultationConflictItem[] = [];
    for (const occ of occurrenceConflicts) {
      for (const c of occ.conflicts) {
        if (!seen.has(c.id)) {
          seen.add(c.id);
          flattened.push(c);
        }
      }
    }
    this.conflicts = flattened;
  }
}

export function materializeWeeklyOccurrences(params: {
  startDate: string;
  endType: RecurrenceEndType;
  occurrenceCount?: number;
  endDate?: string;
  weekdayRules: RecurrenceWeekdayRule[];
}): MaterializedOccurrenceSlot[] {
  const rulesByWeekday = new Map<number, RecurrenceWeekdayRule>();
  for (const rule of params.weekdayRules) {
    rulesByWeekday.set(rule.weekday, rule);
  }

  const startDay = isoDateToDayNumber(params.startDate);
  const result: MaterializedOccurrenceSlot[] = [];

  if (params.endType === "count") {
    const targetCount = params.occurrenceCount ?? 0;
    const maxScanDays = targetCount * 7 + 7;
    for (let offset = 0; offset < maxScanDays && result.length < targetCount; offset++) {
      const scheduledDate = dayNumberToIsoDate(startDay + offset);
      const weekday = getWeekdayIndexMondayFirst(scheduledDate);
      const rule = rulesByWeekday.get(weekday);
      if (rule) {
        result.push({
          scheduledDate,
          weekday,
          startTime: rule.startTime,
          endTime: computeEndTime(rule.startTime, rule.durationMinutes),
          durationMinutes: rule.durationMinutes,
        });
      }
    }
  } else {
    const endDay = isoDateToDayNumber(params.endDate!);
    for (let dayNum = startDay; dayNum <= endDay; dayNum++) {
      const scheduledDate = dayNumberToIsoDate(dayNum);
      const weekday = getWeekdayIndexMondayFirst(scheduledDate);
      const rule = rulesByWeekday.get(weekday);
      if (rule) {
        result.push({
          scheduledDate,
          weekday,
          startTime: rule.startTime,
          endTime: computeEndTime(rule.startTime, rule.durationMinutes),
          durationMinutes: rule.durationMinutes,
        });
        if (result.length > MAX_RECURRENCE_OCCURRENCES) {
          throw new Error(
            `A Recorrência excede o limite máximo de ${MAX_RECURRENCE_OCCURRENCES} Consultas. Reduza o intervalo ou a quantidade.`,
          );
        }
      }
    }
  }

  return result;
}

export async function previewWeeklyRecurrence(
  input: WeeklyRecurrenceInput,
): Promise<RecurrencePreviewResult> {
  const parsed = weeklyRecurrenceInputSchema.parse(input);
  const sortedRules = [...parsed.weekdayRules].sort(
    (a, b) => a.weekday - b.weekday,
  );
  const slots = materializeWeeklyOccurrences({
    startDate: parsed.startDate,
    endType: parsed.endType,
    occurrenceCount: parsed.occurrenceCount,
    endDate: parsed.endDate,
    weekdayRules: sortedRules,
  });

  const conflictsBySlot = await findConflictsForSlots(slots);
  const occurrences: RecurrencePreviewOccurrence[] = slots.map((slot, idx) => ({
    ...slot,
    conflicts: conflictsBySlot[idx] ?? [],
  }));

  const conflictOccurrenceCount = occurrences.filter(
    (o) => o.conflicts.length > 0,
  ).length;

  return {
    occurrences,
    totalOccurrences: occurrences.length,
    conflictOccurrenceCount,
  };
}

export async function createWeeklyRecurrence(
  input: CreateWeeklyRecurrenceInput,
): Promise<CreateWeeklyRecurrenceResult> {
  const parsed = createWeeklyRecurrenceSchema.parse(input);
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

  const sortedRules = [...parsed.weekdayRules].sort(
    (a, b) => a.weekday - b.weekday,
  );
  const slots = materializeWeeklyOccurrences({
    startDate: parsed.startDate,
    endType: parsed.endType,
    occurrenceCount: parsed.occurrenceCount,
    endDate: parsed.endDate,
    weekdayRules: sortedRules,
  });

  if (slots.length === 0) {
    throw new Error(
      "Nenhuma Consulta é gerada no período informado para os dias da semana selecionados.",
    );
  }

  if (!parsed.allowConflict) {
    const conflictsBySlot = await findConflictsForSlots(slots);
    const conflictingOccurrences: RecurrencePreviewOccurrence[] = [];
    for (let i = 0; i < slots.length; i++) {
      const slotConflicts = conflictsBySlot[i] ?? [];
      if (slotConflicts.length > 0) {
        conflictingOccurrences.push({
          ...slots[i],
          conflicts: slotConflicts,
        });
      }
    }
    if (conflictingOccurrences.length > 0) {
      throw new RecurrenceConflictError(conflictingOccurrences);
    }
  }

  const addressOverride =
    parsed.modality === "domicilio" ? parsed.addressOverride : null;
  const effectiveAddress =
    parsed.modality === "consultorio"
      ? settings.clinicAddress
      : (addressOverride ?? patient.address ?? null);

  const recurrenceId = crypto.randomUUID();

  const { createdRecurrence, createdConsultations } = await db.transaction(
    async (tx) => {
      const [rec] = await tx
        .insert(schema.recurrences)
        .values({
          id: recurrenceId,
          patientId: patient.id,
          type: parsed.type,
          modality: parsed.modality,
          addressOverride,
          startDate: parsed.startDate,
          endType: parsed.endType,
          occurrenceCount:
            parsed.endType === "count" ? (parsed.occurrenceCount ?? null) : null,
          endDate: parsed.endType === "until" ? (parsed.endDate ?? null) : null,
          weekdayRules: sortedRules,
        })
        .returning();

      if (!rec) {
        throw new Error("Não foi possível criar a Recorrência.");
      }

      const inserted = await tx
        .insert(schema.consultations)
        .values(
          slots.map((slot) => ({
            id: crypto.randomUUID(),
            patientId: patient.id,
            recurrenceId: rec.id,
            type: parsed.type,
            modality: parsed.modality,
            status: "agendada",
            scheduledDate: slot.scheduledDate,
            startTime: slot.startTime,
            durationMinutes: slot.durationMinutes,
            addressOverride,
            statusNote: null,
          })),
        )
        .returning();

      return { createdRecurrence: rec, createdConsultations: inserted };
    },
  );

  const consultations: Consultation[] = createdConsultations.map((row) => ({
    id: row.id,
    patientId: row.patientId,
    recurrenceId: row.recurrenceId ?? null,
    patientName: patient.name,
    patientPhone: patient.phone,
    patientAddress: patient.address,
    patientStatus: patient.status === "inativo" ? "inativo" : "ativo",
    type: parsed.type,
    modality: parsed.modality,
    status: "agendada",
    scheduledDate: row.scheduledDate,
    startTime: row.startTime,
    endTime: computeEndTime(row.startTime, row.durationMinutes),
    durationMinutes: row.durationMinutes,
    addressOverride,
    effectiveAddress,
    statusNote: null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));

  return {
    recurrence: {
      id: createdRecurrence.id,
      patientId: createdRecurrence.patientId,
      type: parsed.type,
      modality: parsed.modality,
      addressOverride: createdRecurrence.addressOverride,
      startDate: createdRecurrence.startDate,
      endType: parsed.endType,
      occurrenceCount: createdRecurrence.occurrenceCount,
      endDate: createdRecurrence.endDate,
      weekdayRules: createdRecurrence.weekdayRules,
      createdAt: createdRecurrence.createdAt,
      updatedAt: createdRecurrence.updatedAt,
    },
    consultations,
  };
}

export const recurrenceScopeSchema = z.enum(["single", "this_and_following"]);

export const cancelConsultationSeriesSchema = z.object({
  scope: recurrenceScopeSchema.default("single"),
  statusNote: optionalTrimmedText(500),
});

export type CancelConsultationSeriesInput = z.input<
  typeof cancelConsultationSeriesSchema
>;

export interface ScopedConsultationMutationResult {
  consultation: Consultation;
  affectedConsultations: Consultation[];
  affectedCount: number;
}

async function findFollowingScheduledRows(anchor: {
  recurrenceId: string;
  scheduledDate: string;
  startTime: string;
}) {
  const db = getDb();
  return db
    .select()
    .from(schema.consultations)
    .where(
      and(
        eq(schema.consultations.recurrenceId, anchor.recurrenceId),
        eq(schema.consultations.status, "agendada"),
        or(
          gt(schema.consultations.scheduledDate, anchor.scheduledDate),
          and(
            eq(schema.consultations.scheduledDate, anchor.scheduledDate),
            gte(schema.consultations.startTime, anchor.startTime),
          ),
        ),
      ),
    )
    .orderBy(
      asc(schema.consultations.scheduledDate),
      asc(schema.consultations.startTime),
      asc(schema.consultations.createdAt),
    );
}

export async function cancelConsultationSeries(
  id: string,
  input: CancelConsultationSeriesInput,
): Promise<ScopedConsultationMutationResult> {
  const parsed = cancelConsultationSeriesSchema.parse(input);
  const anchor = await getConsultationById(id);
  if (!anchor) {
    throw new Error("Consulta não encontrada.");
  }

  if (parsed.scope === "single" || !anchor.recurrenceId) {
    const updated = await updateConsultationStatus(id, {
      status: "cancelada",
      statusNote: parsed.statusNote,
    });
    return {
      consultation: updated,
      affectedConsultations: [updated],
      affectedCount: 1,
    };
  }

  const targetRows = await findFollowingScheduledRows({
    recurrenceId: anchor.recurrenceId,
    scheduledDate: anchor.scheduledDate,
    startTime: anchor.startTime,
  });

  if (targetRows.length === 0) {
    return {
      consultation: anchor,
      affectedConsultations: [],
      affectedCount: 0,
    };
  }

  const targetIds = targetRows.map((row) => row.id);
  const db = getDb();
  const [settings, patientRows] = await Promise.all([
    getClinicSettings(),
    db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, anchor.patientId))
      .limit(1),
  ]);
  const patient = patientRows[0];

  const updatedRows = await db.transaction(async (tx) => {
    return tx
      .update(schema.consultations)
      .set({
        status: "cancelada",
        statusNote: parsed.statusNote,
        updatedAt: new Date(),
      })
      .where(inArray(schema.consultations.id, targetIds))
      .returning();
  });

  const updatedMap = new Map(updatedRows.map((r) => [r.id, r]));
  const affectedConsultations: Consultation[] = [];

  for (const rowId of targetIds) {
    const row = updatedMap.get(rowId);
    if (!row) continue;
    const type: ConsultationType =
      row.type === "avaliacao" ? "avaliacao" : "acompanhamento";
    const modality: ConsultationModality =
      row.modality === "domicilio" ? "domicilio" : "consultorio";
    const addressOverride = modality === "domicilio" ? row.addressOverride : null;
    const effectiveAddress =
      modality === "consultorio"
        ? settings.clinicAddress
        : (addressOverride ?? patient?.address ?? null);

    affectedConsultations.push({
      id: row.id,
      patientId: row.patientId,
      recurrenceId: row.recurrenceId ?? null,
      patientName: patient?.name ?? anchor.patientName,
      patientPhone: patient?.phone ?? anchor.patientPhone,
      patientAddress: patient?.address ?? anchor.patientAddress,
      patientStatus:
        patient?.status === "inativo" ? "inativo" : anchor.patientStatus,
      type,
      modality,
      status: "cancelada",
      scheduledDate: row.scheduledDate,
      startTime: row.startTime,
      endTime: computeEndTime(row.startTime, row.durationMinutes),
      durationMinutes: row.durationMinutes,
      addressOverride,
      effectiveAddress,
      statusNote: row.statusNote,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }

  const updatedAnchor =
    affectedConsultations.find((c) => c.id === anchor.id) ?? anchor;

  return {
    consultation: updatedAnchor,
    affectedConsultations,
    affectedCount: affectedConsultations.length,
  };
}

export const updateConsultationSeriesSchema = updateConsultationSchema.extend({
  scope: recurrenceScopeSchema.default("single"),
});

export type UpdateConsultationSeriesInput = z.input<
  typeof updateConsultationSeriesSchema
>;

export const rescheduleConsultationSeriesSchema =
  rescheduleConsultationSchema.extend({
    scope: recurrenceScopeSchema.default("single"),
  });

export type RescheduleConsultationSeriesInput = z.input<
  typeof rescheduleConsultationSeriesSchema
>;

function mapUpdatedRowToConsultation(
  row: typeof schema.consultations.$inferSelect,
  patient: typeof schema.patients.$inferSelect,
  clinicAddress: string | null,
): Consultation {
  const type: ConsultationType =
    row.type === "avaliacao" ? "avaliacao" : "acompanhamento";
  const modality: ConsultationModality =
    row.modality === "domicilio" ? "domicilio" : "consultorio";
  const addressOverride = modality === "domicilio" ? row.addressOverride : null;
  const effectiveAddress =
    modality === "consultorio"
      ? clinicAddress
      : (addressOverride ?? patient.address ?? null);
  const status =
    row.status === "realizada" ||
    row.status === "cancelada" ||
    row.status === "falta"
      ? row.status
      : "agendada";

  return {
    id: row.id,
    patientId: row.patientId,
    recurrenceId: row.recurrenceId ?? null,
    patientName: patient.name,
    patientPhone: patient.phone,
    patientAddress: patient.address,
    patientStatus: patient.status === "inativo" ? "inativo" : "ativo",
    type,
    modality,
    status,
    scheduledDate: row.scheduledDate,
    startTime: row.startTime,
    endTime: computeEndTime(row.startTime, row.durationMinutes),
    durationMinutes: row.durationMinutes,
    addressOverride,
    effectiveAddress,
    statusNote: row.statusNote,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function updateConsultationSeries(
  id: string,
  input: UpdateConsultationSeriesInput,
): Promise<ScopedConsultationMutationResult> {
  const parsed = updateConsultationSeriesSchema.parse(input);
  const anchor = await getConsultationById(id);
  if (!anchor) {
    throw new Error("Consulta não encontrada.");
  }

  if (parsed.scope === "single" || !anchor.recurrenceId) {
    const updated = await updateConsultation(id, parsed);
    return {
      consultation: updated,
      affectedConsultations: [updated],
      affectedCount: 1,
    };
  }

  const db = getDb();
  const [settings, patientRows, targetRows] = await Promise.all([
    getClinicSettings(),
    db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, parsed.patientId))
      .limit(1),
    findFollowingScheduledRows({
      recurrenceId: anchor.recurrenceId,
      scheduledDate: anchor.scheduledDate,
      startTime: anchor.startTime,
    }),
  ]);

  const patient = patientRows[0];
  if (!patient) {
    throw new Error("Paciente não encontrado.");
  }

  if (targetRows.length === 0) {
    return {
      consultation: anchor,
      affectedConsultations: [],
      affectedCount: 0,
    };
  }

  const dayDelta =
    isoDateToDayNumber(parsed.scheduledDate) -
    isoDateToDayNumber(anchor.scheduledDate);
  const timeChanged = parsed.startTime !== anchor.startTime;
  const durationChanged = parsed.durationMinutes !== anchor.durationMinutes;
  const addressOverride =
    parsed.modality === "domicilio" ? parsed.addressOverride : null;

  const planned = targetRows.map((row) => {
    const scheduledDate =
      dayDelta !== 0 ? addDays(row.scheduledDate, dayDelta) : row.scheduledDate;
    const startTime = timeChanged ? parsed.startTime : row.startTime;
    const durationMinutes = durationChanged
      ? parsed.durationMinutes
      : row.durationMinutes;
    return {
      id: row.id,
      scheduledDate,
      weekday: getWeekdayIndexMondayFirst(scheduledDate),
      startTime,
      endTime: computeEndTime(startTime, durationMinutes),
      durationMinutes,
    };
  });

  if (!parsed.allowConflict) {
    const conflictsBySlot = await findConflictsForSlots(planned, {
      excludeConsultationIds: planned.map((p) => p.id),
    });
    const conflictingOccurrences: RecurrencePreviewOccurrence[] = [];
    for (let i = 0; i < planned.length; i++) {
      const slotConflicts = conflictsBySlot[i] ?? [];
      if (slotConflicts.length > 0) {
        conflictingOccurrences.push({
          scheduledDate: planned[i].scheduledDate,
          weekday: planned[i].weekday,
          startTime: planned[i].startTime,
          endTime: planned[i].endTime,
          durationMinutes: planned[i].durationMinutes,
          conflicts: slotConflicts,
        });
      }
    }
    if (conflictingOccurrences.length > 0) {
      throw new RecurrenceConflictError(conflictingOccurrences);
    }
  }

  const now = new Date();
  const updatedRows = await db.transaction(async (tx) => {
    const results: (typeof schema.consultations.$inferSelect)[] = [];
    for (const item of planned) {
      const [updated] = await tx
        .update(schema.consultations)
        .set({
          patientId: patient.id,
          type: parsed.type,
          modality: parsed.modality,
          scheduledDate: item.scheduledDate,
          startTime: item.startTime,
          durationMinutes: item.durationMinutes,
          addressOverride,
          updatedAt: now,
        })
        .where(eq(schema.consultations.id, item.id))
        .returning();
      if (updated) {
        results.push(updated);
      }
    }
    return results;
  });

  const affectedConsultations = updatedRows.map((row) =>
    mapUpdatedRowToConsultation(row, patient, settings.clinicAddress),
  );
  const updatedAnchor =
    affectedConsultations.find((c) => c.id === anchor.id) ?? anchor;

  return {
    consultation: updatedAnchor,
    affectedConsultations,
    affectedCount: affectedConsultations.length,
  };
}

export async function rescheduleConsultationSeries(
  id: string,
  input: RescheduleConsultationSeriesInput,
): Promise<ScopedConsultationMutationResult> {
  const parsed = rescheduleConsultationSeriesSchema.parse(input);
  const anchor = await getConsultationById(id);
  if (!anchor) {
    throw new Error("Consulta não encontrada.");
  }

  if (parsed.scope === "single" || !anchor.recurrenceId) {
    const updated = await rescheduleConsultation(id, parsed);
    return {
      consultation: updated,
      affectedConsultations: [updated],
      affectedCount: 1,
    };
  }

  const db = getDb();
  const [settings, patientRows, targetRows] = await Promise.all([
    getClinicSettings(),
    db
      .select()
      .from(schema.patients)
      .where(eq(schema.patients.id, anchor.patientId))
      .limit(1),
    findFollowingScheduledRows({
      recurrenceId: anchor.recurrenceId,
      scheduledDate: anchor.scheduledDate,
      startTime: anchor.startTime,
    }),
  ]);

  const patient = patientRows[0];
  if (!patient) {
    throw new Error("Paciente não encontrado.");
  }

  if (targetRows.length === 0) {
    return {
      consultation: anchor,
      affectedConsultations: [],
      affectedCount: 0,
    };
  }

  const dayDelta =
    isoDateToDayNumber(parsed.scheduledDate) -
    isoDateToDayNumber(anchor.scheduledDate);
  const timeChanged = parsed.startTime !== anchor.startTime;
  const nextAnchorDuration = parsed.durationMinutes ?? anchor.durationMinutes;
  const durationChanged = nextAnchorDuration !== anchor.durationMinutes;

  const planned = targetRows.map((row) => {
    const scheduledDate =
      dayDelta !== 0 ? addDays(row.scheduledDate, dayDelta) : row.scheduledDate;
    const startTime = timeChanged ? parsed.startTime : row.startTime;
    const durationMinutes = durationChanged
      ? nextAnchorDuration
      : row.durationMinutes;
    return {
      id: row.id,
      scheduledDate,
      weekday: getWeekdayIndexMondayFirst(scheduledDate),
      startTime,
      endTime: computeEndTime(startTime, durationMinutes),
      durationMinutes,
    };
  });

  if (!parsed.allowConflict) {
    const conflictsBySlot = await findConflictsForSlots(planned, {
      excludeConsultationIds: planned.map((p) => p.id),
    });
    const conflictingOccurrences: RecurrencePreviewOccurrence[] = [];
    for (let i = 0; i < planned.length; i++) {
      const slotConflicts = conflictsBySlot[i] ?? [];
      if (slotConflicts.length > 0) {
        conflictingOccurrences.push({
          scheduledDate: planned[i].scheduledDate,
          weekday: planned[i].weekday,
          startTime: planned[i].startTime,
          endTime: planned[i].endTime,
          durationMinutes: planned[i].durationMinutes,
          conflicts: slotConflicts,
        });
      }
    }
    if (conflictingOccurrences.length > 0) {
      throw new RecurrenceConflictError(conflictingOccurrences);
    }
  }

  const now = new Date();
  const updatedRows = await db.transaction(async (tx) => {
    const results: (typeof schema.consultations.$inferSelect)[] = [];
    for (const item of planned) {
      const [updated] = await tx
        .update(schema.consultations)
        .set({
          scheduledDate: item.scheduledDate,
          startTime: item.startTime,
          durationMinutes: item.durationMinutes,
          updatedAt: now,
        })
        .where(eq(schema.consultations.id, item.id))
        .returning();
      if (updated) {
        results.push(updated);
      }
    }
    return results;
  });

  const affectedConsultations = updatedRows.map((row) =>
    mapUpdatedRowToConsultation(row, patient, settings.clinicAddress),
  );
  const updatedAnchor =
    affectedConsultations.find((c) => c.id === anchor.id) ?? anchor;

  return {
    consultation: updatedAnchor,
    affectedConsultations,
    affectedCount: affectedConsultations.length,
  };
}
