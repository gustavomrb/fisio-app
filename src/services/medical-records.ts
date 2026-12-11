import crypto from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import type {
  ConsultationModality,
  ConsultationType,
} from "@/lib/clinic-identity";
import { matchesSearchQuery } from "@/lib/clinical-text";
import { computeEndTime } from "@/lib/schedule";
import {
  isoDateSchema,
  type ConsultationStatus,
} from "@/services/consultations";

export type ClinicalRecordFilter = "all" | "assessments" | "evolutions";
export type ClinicalRecordOrder = "desc" | "asc";

const clinicalContentSchema = z
  .string()
  .trim()
  .min(1, "Informe o texto do registro clínico.")
  .max(20_000, "O registro clínico pode ter no máximo 20.000 caracteres.");

const optionalConsultationIdSchema = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((value) => (value ? value : null));

export const createAssessmentSchema = z.object({
  patientId: z.string().trim().min(1, "Informe o Paciente."),
  consultationId: optionalConsultationIdSchema,
  assessmentDate: isoDateSchema,
  content: clinicalContentSchema,
});

export type CreateAssessmentInput = z.input<typeof createAssessmentSchema>;

export const updateAssessmentSchema = z.object({
  assessmentDate: isoDateSchema,
  content: clinicalContentSchema,
});

export type UpdateAssessmentInput = z.input<typeof updateAssessmentSchema>;

export const createEvolutionSchema = z.object({
  consultationId: z.string().trim().min(1, "Selecione a Consulta."),
  content: clinicalContentSchema,
});

export type CreateEvolutionInput = z.input<typeof createEvolutionSchema>;

export const updateEvolutionSchema = z.object({
  content: clinicalContentSchema,
});

export type UpdateEvolutionInput = z.input<typeof updateEvolutionSchema>;

export interface LinkedConsultationSummary {
  id: string;
  type: ConsultationType;
  modality: ConsultationModality;
  status: ConsultationStatus;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
}

export interface ClinicalAssessment {
  id: string;
  patientId: string;
  consultationId: string | null;
  assessmentDate: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
  consultation: LinkedConsultationSummary | null;
}

export interface ClinicalEvolution {
  id: string;
  patientId: string;
  consultationId: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
  consultation: LinkedConsultationSummary;
}

export interface PendingClinicalConsultation {
  id: string;
  patientId: string;
  type: ConsultationType;
  modality: ConsultationModality;
  status: "realizada";
  scheduledDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  requiredRecordType: "avaliacao" | "evolucao";
  hasEvolution: boolean;
}

export type MedicalRecordEntry =
  | {
      kind: "assessment";
      id: string;
      sortDate: string;
      sortTime: string | null;
      sortTimestamp: number;
      assessment: ClinicalAssessment;
    }
  | {
      kind: "evolution";
      id: string;
      sortDate: string;
      sortTime: string;
      sortTimestamp: number;
      evolution: ClinicalEvolution;
    }
  | {
      kind: "pending_consultation";
      id: string;
      sortDate: string;
      sortTime: string;
      sortTimestamp: number;
      consultation: PendingClinicalConsultation;
    };

export interface PatientMedicalRecord {
  patientId: string;
  entries: MedicalRecordEntry[];
  pendingConsultations: PendingClinicalConsultation[];
  pendingCount: number;
  latestAssessment: ClinicalAssessment | null;
  latestEvolution: ClinicalEvolution | null;
  realizedConsultationsWithoutEvolution: LinkedConsultationSummary[];
  counts: {
    total: number;
    assessments: number;
    evolutions: number;
    pending: number;
  };
}

export interface PatientClinicalSummary {
  patientId: string;
  latestAssessment: ClinicalAssessment | null;
  recentEvolutions: ClinicalEvolution[];
  pendingCount: number;
}

function mapConsultationSummary(
  row: typeof schema.consultations.$inferSelect,
): LinkedConsultationSummary {
  return {
    id: row.id,
    type: row.type === "avaliacao" ? "avaliacao" : "acompanhamento",
    modality: row.modality === "domicilio" ? "domicilio" : "consultorio",
    status: (row.status as ConsultationStatus) ?? "agendada",
    scheduledDate: row.scheduledDate,
    startTime: row.startTime,
    endTime: computeEndTime(row.startTime, row.durationMinutes),
    durationMinutes: row.durationMinutes,
  };
}

function mapAssessment(
  row: typeof schema.clinicalAssessments.$inferSelect,
  consultationRow: typeof schema.consultations.$inferSelect | null,
): ClinicalAssessment {
  return {
    id: row.id,
    patientId: row.patientId,
    consultationId: row.consultationId,
    assessmentDate: row.assessmentDate,
    content: row.content,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    consultation: consultationRow
      ? mapConsultationSummary(consultationRow)
      : null,
  };
}

function mapEvolution(
  row: typeof schema.clinicalEvolutions.$inferSelect,
  consultationRow: typeof schema.consultations.$inferSelect,
): ClinicalEvolution {
  return {
    id: row.id,
    patientId: row.patientId,
    consultationId: row.consultationId,
    content: row.content,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    consultation: mapConsultationSummary(consultationRow),
  };
}

function compareEntriesDesc(
  a: { sortDate: string; sortTime: string | null; sortTimestamp: number; id: string },
  b: { sortDate: string; sortTime: string | null; sortTimestamp: number; id: string },
): number {
  const dateDiff = b.sortDate.localeCompare(a.sortDate);
  if (dateDiff !== 0) return dateDiff;

  const timeA = a.sortTime ?? "";
  const timeB = b.sortTime ?? "";
  const timeDiff = timeB.localeCompare(timeA);
  if (timeDiff !== 0) return timeDiff;

  const tsDiff = b.sortTimestamp - a.sortTimestamp;
  if (tsDiff !== 0) return tsDiff;

  return b.id.localeCompare(a.id);
}

function compareAssessmentsDesc(
  a: ClinicalAssessment,
  b: ClinicalAssessment,
): number {
  return compareEntriesDesc(
    {
      sortDate: a.assessmentDate,
      sortTime: a.consultation?.startTime ?? null,
      sortTimestamp: a.createdAt.getTime(),
      id: a.id,
    },
    {
      sortDate: b.assessmentDate,
      sortTime: b.consultation?.startTime ?? null,
      sortTimestamp: b.createdAt.getTime(),
      id: b.id,
    },
  );
}

function compareEvolutionsDesc(
  a: ClinicalEvolution,
  b: ClinicalEvolution,
): number {
  return compareEntriesDesc(
    {
      sortDate: a.consultation.scheduledDate,
      sortTime: a.consultation.startTime,
      sortTimestamp: a.createdAt.getTime(),
      id: a.id,
    },
    {
      sortDate: b.consultation.scheduledDate,
      sortTime: b.consultation.startTime,
      sortTimestamp: b.createdAt.getTime(),
      id: b.id,
    },
  );
}

function isConsultationClinicallyPending(
  consultation: { id: string; type: string; status: string },
  assessmentConsultationIds: ReadonlySet<string>,
  evolutionConsultationIds: ReadonlySet<string>,
): boolean {
  if (consultation.status !== "realizada") return false;
  if (consultation.type === "avaliacao") {
    return !assessmentConsultationIds.has(consultation.id);
  }
  return !evolutionConsultationIds.has(consultation.id);
}

function isUniqueConstraintError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code =
    "code" in error && typeof error.code === "string"
      ? error.code
      : "cause" in error &&
          error.cause &&
          typeof error.cause === "object" &&
          "code" in error.cause &&
          typeof error.cause.code === "string"
        ? error.cause.code
        : null;
  return code === "23505";
}

export async function createAssessment(
  input: CreateAssessmentInput,
): Promise<ClinicalAssessment> {
  const parsed = createAssessmentSchema.parse(input);
  const db = getDb();

  const [patient] = await db
    .select({ id: schema.patients.id })
    .from(schema.patients)
    .where(eq(schema.patients.id, parsed.patientId))
    .limit(1);

  if (!patient) {
    throw new Error("Paciente não encontrado.");
  }

  let linkedConsultation: typeof schema.consultations.$inferSelect | null =
    null;

  if (parsed.consultationId) {
    const [consultation] = await db
      .select()
      .from(schema.consultations)
      .where(eq(schema.consultations.id, parsed.consultationId))
      .limit(1);

    if (!consultation) {
      throw new Error("Consulta não encontrada.");
    }

    if (consultation.patientId !== parsed.patientId) {
      throw new Error("A Consulta selecionada pertence a outro Paciente.");
    }

    if (consultation.type !== "avaliacao") {
      throw new Error(
        "Uma Avaliação só pode ser vinculada a uma Consulta do tipo avaliação.",
      );
    }

    if (consultation.status !== "realizada") {
      throw new Error(
        "A Consulta precisa estar marcada como realizada para vincular uma Avaliação.",
      );
    }

    const [existingLinked] = await db
      .select({ id: schema.clinicalAssessments.id })
      .from(schema.clinicalAssessments)
      .where(eq(schema.clinicalAssessments.consultationId, consultation.id))
      .limit(1);

    if (existingLinked) {
      throw new Error(
        "Esta Consulta de avaliação já possui uma Avaliação registrada.",
      );
    }

    linkedConsultation = consultation;
  }

  const now = new Date();
  const id = crypto.randomUUID();

  try {
    const [created] = await db
      .insert(schema.clinicalAssessments)
      .values({
        id,
        patientId: parsed.patientId,
        consultationId: parsed.consultationId,
        assessmentDate: parsed.assessmentDate,
        content: parsed.content,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (!created) {
      throw new Error("Não foi possível registrar a Avaliação.");
    }

    return mapAssessment(created, linkedConsultation);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new Error(
        "Esta Consulta de avaliação já possui uma Avaliação registrada.",
      );
    }
    throw error;
  }
}

export async function updateAssessment(
  id: string,
  input: UpdateAssessmentInput,
): Promise<ClinicalAssessment> {
  const parsed = updateAssessmentSchema.parse(input);
  const db = getDb();

  const [updated] = await db
    .update(schema.clinicalAssessments)
    .set({
      assessmentDate: parsed.assessmentDate,
      content: parsed.content,
      updatedAt: new Date(),
    })
    .where(eq(schema.clinicalAssessments.id, id))
    .returning();

  if (!updated) {
    throw new Error("Avaliação não encontrada.");
  }

  let linkedConsultation: typeof schema.consultations.$inferSelect | null =
    null;
  if (updated.consultationId) {
    const [consultation] = await db
      .select()
      .from(schema.consultations)
      .where(eq(schema.consultations.id, updated.consultationId))
      .limit(1);
    linkedConsultation = consultation ?? null;
  }

  return mapAssessment(updated, linkedConsultation);
}

export async function deleteAssessment(
  id: string,
): Promise<{ id: string; patientId: string }> {
  const db = getDb();

  const [deleted] = await db
    .delete(schema.clinicalAssessments)
    .where(eq(schema.clinicalAssessments.id, id))
    .returning({
      id: schema.clinicalAssessments.id,
      patientId: schema.clinicalAssessments.patientId,
    });

  if (!deleted) {
    throw new Error("Avaliação não encontrada.");
  }

  return deleted;
}

export async function createEvolution(
  input: CreateEvolutionInput,
): Promise<ClinicalEvolution> {
  const parsed = createEvolutionSchema.parse(input);
  const db = getDb();

  const [consultation] = await db
    .select()
    .from(schema.consultations)
    .where(eq(schema.consultations.id, parsed.consultationId))
    .limit(1);

  if (!consultation) {
    throw new Error("Consulta não encontrada.");
  }

  if (consultation.status !== "realizada") {
    throw new Error(
      "A Consulta precisa estar marcada como realizada para registrar uma Evolução.",
    );
  }

  const [existing] = await db
    .select({ id: schema.clinicalEvolutions.id })
    .from(schema.clinicalEvolutions)
    .where(eq(schema.clinicalEvolutions.consultationId, consultation.id))
    .limit(1);

  if (existing) {
    throw new Error("Esta Consulta já possui uma Evolução registrada.");
  }

  const now = new Date();
  const id = crypto.randomUUID();

  try {
    const [created] = await db
      .insert(schema.clinicalEvolutions)
      .values({
        id,
        patientId: consultation.patientId,
        consultationId: consultation.id,
        content: parsed.content,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (!created) {
      throw new Error("Não foi possível registrar a Evolução.");
    }

    return mapEvolution(created, consultation);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new Error("Esta Consulta já possui uma Evolução registrada.");
    }
    throw error;
  }
}

export async function updateEvolution(
  id: string,
  input: UpdateEvolutionInput,
): Promise<ClinicalEvolution> {
  const parsed = updateEvolutionSchema.parse(input);
  const db = getDb();

  const [updated] = await db
    .update(schema.clinicalEvolutions)
    .set({
      content: parsed.content,
      updatedAt: new Date(),
    })
    .where(eq(schema.clinicalEvolutions.id, id))
    .returning();

  if (!updated) {
    throw new Error("Evolução não encontrada.");
  }

  const [consultation] = await db
    .select()
    .from(schema.consultations)
    .where(eq(schema.consultations.id, updated.consultationId))
    .limit(1);

  if (!consultation) {
    throw new Error("Consulta vinculada não encontrada.");
  }

  return mapEvolution(updated, consultation);
}

export async function deleteEvolution(
  id: string,
): Promise<{ id: string; patientId: string }> {
  const db = getDb();

  const [deleted] = await db
    .delete(schema.clinicalEvolutions)
    .where(eq(schema.clinicalEvolutions.id, id))
    .returning({
      id: schema.clinicalEvolutions.id,
      patientId: schema.clinicalEvolutions.patientId,
    });

  if (!deleted) {
    throw new Error("Evolução não encontrada.");
  }

  return deleted;
}

export async function getPatientMedicalRecord(
  patientId: string,
  options?: {
    filter?: ClinicalRecordFilter;
    search?: string;
    order?: ClinicalRecordOrder;
  },
): Promise<PatientMedicalRecord> {
  const filter: ClinicalRecordFilter = options?.filter ?? "all";
  const search = options?.search?.trim() ?? "";
  const order: ClinicalRecordOrder = options?.order ?? "desc";

  const db = getDb();

  const [assessmentRows, evolutionRows, consultationRows] = await Promise.all([
    db
      .select()
      .from(schema.clinicalAssessments)
      .where(eq(schema.clinicalAssessments.patientId, patientId)),
    db
      .select()
      .from(schema.clinicalEvolutions)
      .where(eq(schema.clinicalEvolutions.patientId, patientId)),
    db
      .select()
      .from(schema.consultations)
      .where(eq(schema.consultations.patientId, patientId)),
  ]);

  const consultationMap = new Map(consultationRows.map((c) => [c.id, c]));
  const assessmentByConsultationId = new Set(
    assessmentRows
      .map((a) => a.consultationId)
      .filter((id): id is string => Boolean(id)),
  );
  const evolutionByConsultationId = new Set(
    evolutionRows.map((e) => e.consultationId),
  );

  const assessments = assessmentRows
    .map((row) =>
      mapAssessment(
        row,
        row.consultationId
          ? (consultationMap.get(row.consultationId) ?? null)
          : null,
      ),
    )
    .sort(compareAssessmentsDesc);

  const evolutions = evolutionRows
    .map((row) => {
      const consultation = consultationMap.get(row.consultationId);
      if (!consultation) return null;
      return mapEvolution(row, consultation);
    })
    .filter((item): item is ClinicalEvolution => item !== null)
    .sort(compareEvolutionsDesc);

  const realizedConsultations = consultationRows
    .filter((c) => c.status === "realizada")
    .map(mapConsultationSummary)
    .sort((a, b) => {
      const dateDiff = b.scheduledDate.localeCompare(a.scheduledDate);
      if (dateDiff !== 0) return dateDiff;
      return b.startTime.localeCompare(a.startTime);
    });

  const pendingConsultations: PendingClinicalConsultation[] =
    realizedConsultations
      .filter((c) =>
        isConsultationClinicallyPending(
          c,
          assessmentByConsultationId,
          evolutionByConsultationId,
        ),
      )
      .map((c) => ({
        ...c,
        patientId,
        status: "realizada" as const,
        requiredRecordType: c.type === "avaliacao" ? "avaliacao" : "evolucao",
        hasEvolution: evolutionByConsultationId.has(c.id),
      }));

  const realizedConsultationsWithoutEvolution = realizedConsultations.filter(
    (c) => !evolutionByConsultationId.has(c.id),
  );

  const rawEntries: MedicalRecordEntry[] = [];

  if (filter === "all" || filter === "assessments") {
    for (const assessment of assessments) {
      if (search && !matchesSearchQuery(assessment.content, search)) continue;
      rawEntries.push({
        kind: "assessment",
        id: `assessment:${assessment.id}`,
        sortDate: assessment.assessmentDate,
        sortTime: assessment.consultation?.startTime ?? null,
        sortTimestamp: assessment.createdAt.getTime(),
        assessment,
      });
    }
  }

  if (filter === "all" || filter === "evolutions") {
    for (const evolution of evolutions) {
      if (search && !matchesSearchQuery(evolution.content, search)) continue;
      rawEntries.push({
        kind: "evolution",
        id: `evolution:${evolution.id}`,
        sortDate: evolution.consultation.scheduledDate,
        sortTime: evolution.consultation.startTime,
        sortTimestamp: evolution.createdAt.getTime(),
        evolution,
      });
    }
  }

  if (filter === "all" && !search) {
    for (const pending of pendingConsultations) {
      const rawConsultation = consultationMap.get(pending.id);
      rawEntries.push({
        kind: "pending_consultation",
        id: `pending:${pending.id}`,
        sortDate: pending.scheduledDate,
        sortTime: pending.startTime,
        sortTimestamp: rawConsultation?.createdAt.getTime() ?? 0,
        consultation: pending,
      });
    }
  }

  rawEntries.sort((a, b) =>
    order === "asc" ? compareEntriesDesc(b, a) : compareEntriesDesc(a, b),
  );

  return {
    patientId,
    entries: rawEntries,
    pendingConsultations,
    pendingCount: pendingConsultations.length,
    latestAssessment: assessments[0] ?? null,
    latestEvolution: evolutions[0] ?? null,
    realizedConsultationsWithoutEvolution,
    counts: {
      total: assessments.length + evolutions.length + pendingConsultations.length,
      assessments: assessments.length,
      evolutions: evolutions.length,
      pending: pendingConsultations.length,
    },
  };
}

export async function listClinicalSummariesByPatientIds(
  patientIds: string[],
): Promise<Record<string, PatientClinicalSummary>> {
  const uniqueIds = Array.from(new Set(patientIds.filter(Boolean)));
  if (uniqueIds.length === 0) return {};

  const db = getDb();

  const [assessmentRows, evolutionRows, consultationRows] = await Promise.all([
    db
      .select()
      .from(schema.clinicalAssessments)
      .where(inArray(schema.clinicalAssessments.patientId, uniqueIds)),
    db
      .select()
      .from(schema.clinicalEvolutions)
      .where(inArray(schema.clinicalEvolutions.patientId, uniqueIds)),
    db
      .select()
      .from(schema.consultations)
      .where(inArray(schema.consultations.patientId, uniqueIds)),
  ]);

  const consultationMap = new Map(consultationRows.map((c) => [c.id, c]));

  const result: Record<string, PatientClinicalSummary> = {};
  for (const id of uniqueIds) {
    result[id] = {
      patientId: id,
      latestAssessment: null,
      recentEvolutions: [],
      pendingCount: 0,
    };
  }

  const assessmentsByPatient = new Map<string, ClinicalAssessment[]>();
  const assessmentConsultationIds = new Set<string>();
  for (const row of assessmentRows) {
    if (row.consultationId) assessmentConsultationIds.add(row.consultationId);
    const list = assessmentsByPatient.get(row.patientId) ?? [];
    list.push(
      mapAssessment(
        row,
        row.consultationId
          ? (consultationMap.get(row.consultationId) ?? null)
          : null,
      ),
    );
    assessmentsByPatient.set(row.patientId, list);
  }

  const evolutionsByPatient = new Map<string, ClinicalEvolution[]>();
  const evolutionConsultationIds = new Set<string>();
  for (const row of evolutionRows) {
    evolutionConsultationIds.add(row.consultationId);
    const consultation = consultationMap.get(row.consultationId);
    if (!consultation) continue;
    const list = evolutionsByPatient.get(row.patientId) ?? [];
    list.push(mapEvolution(row, consultation));
    evolutionsByPatient.set(row.patientId, list);
  }

  for (const c of consultationRows) {
    const summary = result[c.patientId];
    if (!summary) continue;
    if (
      isConsultationClinicallyPending(
        c,
        assessmentConsultationIds,
        evolutionConsultationIds,
      )
    ) {
      summary.pendingCount += 1;
    }
  }

  for (const id of uniqueIds) {
    const assessments = (assessmentsByPatient.get(id) ?? []).sort(
      compareAssessmentsDesc,
    );
    const evolutions = (evolutionsByPatient.get(id) ?? []).sort(
      compareEvolutionsDesc,
    );
    result[id].latestAssessment = assessments[0] ?? null;
    result[id].recentEvolutions = evolutions.slice(0, 3);
  }

  return result;
}
