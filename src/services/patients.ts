import crypto from "node:crypto";
import { and, asc, eq, ilike, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";

export type PatientStatus = "ativo" | "inativo";

export interface Patient {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  notes: string | null;
  status: PatientStatus;
  inactivatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const optionalTrimmedText = (maxLength: number) =>
  z
    .string()
    .trim()
    .max(maxLength)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null));

export const patientPayloadSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Informe o nome do Paciente.")
    .max(160, "O nome do Paciente pode ter no máximo 160 caracteres."),
  phone: optionalTrimmedText(40),
  address: optionalTrimmedText(300),
  notes: optionalTrimmedText(2000),
});

export type CreatePatientInput = z.input<typeof patientPayloadSchema>;
export type UpdatePatientInput = z.input<typeof patientPayloadSchema>;

export const patientStatusFilterSchema = z.enum(["ativo", "inativo", "todos"]);
export type PatientStatusFilter = z.infer<typeof patientStatusFilterSchema>;

export interface ListPatientsInput {
  search?: string;
  status?: PatientStatusFilter;
}

export interface ListPatientsResult {
  patients: Patient[];
  counts: {
    ativo: number;
    inativo: number;
  };
}

function mapPatientRow(row: typeof schema.patients.$inferSelect): Patient {
  return {
    ...row,
    status: row.status === "inativo" ? "inativo" : "ativo",
  };
}

function escapeLikePattern(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

export async function createPatient(
  input: CreatePatientInput,
): Promise<Patient> {
  const parsed = patientPayloadSchema.parse(input);
  const db = getDb();

  const [created] = await db
    .insert(schema.patients)
    .values({
      id: crypto.randomUUID(),
      name: parsed.name,
      phone: parsed.phone,
      address: parsed.address,
      notes: parsed.notes,
      status: "ativo",
      inactivatedAt: null,
    })
    .returning();

  if (!created) {
    throw new Error("Não foi possível cadastrar o Paciente.");
  }

  return mapPatientRow(created);
}

export async function getPatientById(id: string): Promise<Patient | null> {
  const trimmedId = id.trim();
  if (!trimmedId) return null;

  const db = getDb();
  const [found] = await db
    .select()
    .from(schema.patients)
    .where(eq(schema.patients.id, trimmedId))
    .limit(1);

  return found ? mapPatientRow(found) : null;
}

export async function updatePatient(
  id: string,
  input: UpdatePatientInput,
): Promise<Patient> {
  const parsed = patientPayloadSchema.parse(input);
  const db = getDb();

  const [updated] = await db
    .update(schema.patients)
    .set({
      name: parsed.name,
      phone: parsed.phone,
      address: parsed.address,
      notes: parsed.notes,
      updatedAt: new Date(),
    })
    .where(eq(schema.patients.id, id))
    .returning();

  if (!updated) {
    throw new Error("Paciente não encontrado.");
  }

  return mapPatientRow(updated);
}

export async function listPatients(
  input: ListPatientsInput = {},
): Promise<ListPatientsResult> {
  const statusFilter = patientStatusFilterSchema.parse(input.status ?? "ativo");
  const search = input.search?.trim() ?? "";

  const db = getDb();

  const conditions: SQL[] = [];
  if (statusFilter !== "todos") {
    conditions.push(eq(schema.patients.status, statusFilter));
  }
  if (search.length > 0) {
    conditions.push(
      ilike(schema.patients.name, `%${escapeLikePattern(search)}%`),
    );
  }

  const [rows, statusCounts] = await Promise.all([
    db
      .select()
      .from(schema.patients)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(sql`lower(${schema.patients.name})`), asc(schema.patients.createdAt)),
    db
      .select({
        status: schema.patients.status,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.patients)
      .groupBy(schema.patients.status),
  ]);

  const counts = { ativo: 0, inativo: 0 };
  for (const entry of statusCounts) {
    if (entry.status === "ativo") counts.ativo = entry.count;
    if (entry.status === "inativo") counts.inativo = entry.count;
  }

  return {
    patients: rows.map(mapPatientRow),
    counts,
  };
}

export async function inactivatePatient(id: string): Promise<Patient> {
  const db = getDb();

  const [updated] = await db
    .update(schema.patients)
    .set({
      status: "inativo",
      inactivatedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(schema.patients.id, id))
    .returning();

  if (!updated) {
    throw new Error("Paciente não encontrado.");
  }

  return mapPatientRow(updated);
}

export async function reactivatePatient(id: string): Promise<Patient> {
  const db = getDb();

  const [updated] = await db
    .update(schema.patients)
    .set({
      status: "ativo",
      inactivatedAt: null,
      updatedAt: new Date(),
    })
    .where(eq(schema.patients.id, id))
    .returning();

  if (!updated) {
    throw new Error("Paciente não encontrado.");
  }

  return mapPatientRow(updated);
}
