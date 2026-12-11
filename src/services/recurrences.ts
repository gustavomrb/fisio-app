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
  mapConsultationRow,
  rescheduleConsultation,
  rescheduleConsultationSchema,
  startTimeSchema,
  updateConsultation,
  updateConsultationSchema,
  updateConsultationStatus,
  type Consultation,
  type ConsultationConflictItem,
} from "@/services/consultations";
import {
  assertPackageCanAllocate,
  createStandaloneChargeIfNeeded,
  optionalPackageIdSchema,
  priceCentsSchema,
  recalculatePackageStatus,
  switchConsultationBillingTx,
  syncStandaloneChargeForStatusChange,
  syncStandaloneChargeReferenceDate,
} from "@/services/financial";
import { getClinicSettings, getDefaultPriceCents } from "@/services/settings";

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
  packageId: optionalPackageIdSchema,
  priceCents: priceCentsSchema.nullable().optional(),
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

async function assertNoSeriesConflicts(
  slots: ReadonlyArray<MaterializedOccurrenceSlot>,
  excludeConsultationIds?: string[],
): Promise<void> {
  const conflictsBySlot = await findConflictsForSlots(slots, {
    excludeConsultationIds,
  });
  const conflictingOccurrences: RecurrencePreviewOccurrence[] = [];
  for (let i = 0; i < slots.length; i++) {
    const slotConflicts = conflictsBySlot[i] ?? [];
    if (slotConflicts.length > 0) {
      conflictingOccurrences.push({
        scheduledDate: slots[i].scheduledDate,
        weekday: slots[i].weekday,
        startTime: slots[i].startTime,
        endTime: slots[i].endTime,
        durationMinutes: slots[i].durationMinutes,
        conflicts: slotConflicts,
      });
    }
  }
  if (conflictingOccurrences.length > 0) {
    throw new RecurrenceConflictError(conflictingOccurrences);
  }
}

function buildSeriesPlannedSlots(
  anchor: Consultation,
  targetRows: ReadonlyArray<typeof schema.consultations.$inferSelect>,
  next: {
    scheduledDate: string;
    startTime: string;
    durationMinutes: number;
  },
) {
  const dayDelta =
    isoDateToDayNumber(next.scheduledDate) -
    isoDateToDayNumber(anchor.scheduledDate);
  const timeChanged = next.startTime !== anchor.startTime;
  const durationChanged = next.durationMinutes !== anchor.durationMinutes;

  return targetRows.map((row) => {
    const scheduledDate =
      dayDelta !== 0 ? addDays(row.scheduledDate, dayDelta) : row.scheduledDate;
    const startTime = timeChanged ? next.startTime : row.startTime;
    const durationMinutes = durationChanged
      ? next.durationMinutes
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
    await assertNoSeriesConflicts(slots);
  }

  const addressOverride =
    parsed.modality === "domicilio" ? parsed.addressOverride : null;
  const packageId = parsed.packageId ?? null;
  const resolvedPriceCents = packageId
    ? null
    : parsed.priceCents !== undefined && parsed.priceCents !== null
      ? parsed.priceCents
      : getDefaultPriceCents(settings, parsed.type, parsed.modality);

  const recurrenceId = crypto.randomUUID();

  const { createdRecurrence, createdConsultations } = await db.transaction(
    async (tx) => {
      if (packageId) {
        await assertPackageCanAllocate(tx, {
          packageId,
          patientId: patient.id,
          slotsNeeded: slots.length,
        });
      }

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
            packageId,
            priceCents: resolvedPriceCents,
            noShowWaived: false,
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

      if (!packageId && resolvedPriceCents && resolvedPriceCents > 0) {
        for (const c of inserted) {
          await createStandaloneChargeIfNeeded(tx, {
            patientId: patient.id,
            consultationId: c.id,
            type: parsed.type,
            modality: parsed.modality,
            priceCents: resolvedPriceCents,
            referenceDate: c.scheduledDate,
          });
        }
      }

      return { createdRecurrence: rec, createdConsultations: inserted };
    },
  );

  const consultations: Consultation[] = createdConsultations.map((row) =>
    mapConsultationRow({ consultation: row, patient }, settings.clinicAddress),
  );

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

async function loadChargesByConsultationIds(
  consultationIds: string[],
): Promise<Map<string, typeof schema.charges.$inferSelect>> {
  if (consultationIds.length === 0) return new Map();
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.charges)
    .where(inArray(schema.charges.consultationId, consultationIds));
  return new Map(
    rows
      .filter((ch): ch is typeof ch & { consultationId: string } =>
        Boolean(ch.consultationId),
      )
      .map((ch) => [ch.consultationId, ch]),
  );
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
  if (!patient) {
    throw new Error("Paciente não encontrado.");
  }

  const { updatedRows, financialWarning } = await db.transaction(async (tx) => {
    const updated = await tx
      .update(schema.consultations)
      .set({
        status: "cancelada",
        statusNote: parsed.statusNote,
        noShowWaived: false,
        updatedAt: new Date(),
      })
      .where(inArray(schema.consultations.id, targetIds))
      .returning();

    const affectedPackageIds = new Set<string>();
    let warning: string | null = null;

    for (const row of updated) {
      if (row.packageId) {
        affectedPackageIds.add(row.packageId);
      } else {
        const res = await syncStandaloneChargeForStatusChange(tx, {
          consultation: {
            id: row.id,
            patientId: row.patientId,
            type: row.type === "avaliacao" ? "avaliacao" : "acompanhamento",
            modality:
              row.modality === "domicilio" ? "domicilio" : "consultorio",
            scheduledDate: row.scheduledDate,
            packageId: row.packageId,
            priceCents: row.priceCents,
          },
          nextStatus: "cancelada",
          nextNoShowWaived: false,
        });
        if (res.financialWarning && !warning) {
          warning = res.financialWarning;
        }
      }
    }

    for (const pkgId of affectedPackageIds) {
      await recalculatePackageStatus(tx, pkgId);
    }

    return { updatedRows: updated, financialWarning: warning };
  });

  const updatedMap = new Map(updatedRows.map((r) => [r.id, r]));
  const chargeMap = await loadChargesByConsultationIds(targetIds);
  const affectedConsultations: Consultation[] = [];

  for (const rowId of targetIds) {
    const row = updatedMap.get(rowId);
    if (!row) continue;
    affectedConsultations.push(
      mapConsultationRow(
        {
          consultation: row,
          patient,
          charge: chargeMap.get(row.id) ?? null,
        },
        settings.clinicAddress,
      ),
    );
  }

  const updatedAnchorBase =
    affectedConsultations.find((c) => c.id === anchor.id) ?? anchor;
  const updatedAnchor = financialWarning
    ? { ...updatedAnchorBase, financialWarning }
    : updatedAnchorBase;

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

  const addressOverride =
    parsed.modality === "domicilio" ? parsed.addressOverride : null;
  const planned = buildSeriesPlannedSlots(anchor, targetRows, {
    scheduledDate: parsed.scheduledDate,
    startTime: parsed.startTime,
    durationMinutes: parsed.durationMinutes,
  });

  if (!parsed.allowConflict) {
    await assertNoSeriesConflicts(
      planned,
      planned.map((p) => p.id),
    );
  }

  const now = new Date();
  const targetById = new Map(targetRows.map((r) => [r.id, r]));
  const hasExplicitPackage = input.packageId !== undefined;

  const updatedRows = await db.transaction(async (tx) => {
    const results: (typeof schema.consultations.$inferSelect)[] = [];
    const affectedPackageIds = new Set<string>();

    for (const item of planned) {
      const current = targetById.get(item.id);
      if (!current) continue;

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
        nextScheduledDate: item.scheduledDate,
      });

      const [updated] = await tx
        .update(schema.consultations)
        .set({
          patientId: patient.id,
          packageId: billing.packageId,
          priceCents: billing.priceCents,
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
        if (current.packageId) affectedPackageIds.add(current.packageId);
        if (billing.packageId) affectedPackageIds.add(billing.packageId);
        results.push(updated);
      }
    }

    for (const pkgId of affectedPackageIds) {
      await recalculatePackageStatus(tx, pkgId);
    }

    return results;
  });

  const chargeMap = await loadChargesByConsultationIds(
    updatedRows.map((r) => r.id),
  );
  const affectedConsultations = updatedRows.map((row) =>
    mapConsultationRow(
      {
        consultation: row,
        patient,
        charge: chargeMap.get(row.id) ?? null,
      },
      settings.clinicAddress,
    ),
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

  const planned = buildSeriesPlannedSlots(anchor, targetRows, {
    scheduledDate: parsed.scheduledDate,
    startTime: parsed.startTime,
    durationMinutes: parsed.durationMinutes ?? anchor.durationMinutes,
  });

  if (!parsed.allowConflict) {
    await assertNoSeriesConflicts(
      planned,
      planned.map((p) => p.id),
    );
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
        await syncStandaloneChargeReferenceDate(tx, item.id, item.scheduledDate);
        results.push(updated);
      }
    }
    return results;
  });

  const chargeMap = await loadChargesByConsultationIds(
    updatedRows.map((r) => r.id),
  );
  const affectedConsultations = updatedRows.map((row) =>
    mapConsultationRow(
      {
        consultation: row,
        patient,
        charge: chargeMap.get(row.id) ?? null,
      },
      settings.clinicAddress,
    ),
  );
  const updatedAnchor =
    affectedConsultations.find((c) => c.id === anchor.id) ?? anchor;

  return {
    consultation: updatedAnchor,
    affectedConsultations,
    affectedCount: affectedConsultations.length,
  };
}
