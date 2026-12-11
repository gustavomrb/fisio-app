import crypto from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import type {
  ConsultationModality,
  ConsultationType,
} from "@/lib/clinic-identity";
import { getTodayIsoDate, isValidIsoDate } from "@/lib/schedule";

export type PackageStatus = "ativo" | "concluido" | "cancelado";
export type ChargeOrigin = "consulta_avulsa" | "pacote";
export type ChargeStatus = "pendente" | "paga" | "cancelada";

export const PAID_CHARGE_WARNING_MESSAGE =
  "A Cobrança avulsa desta Consulta já está paga e não foi alterada automaticamente. Decida manualmente como tratar o valor recebido.";

const financialIsoDateSchema = z
  .string()
  .trim()
  .refine((val) => isValidIsoDate(val), {
    message: "Informe uma data válida no formato AAAA-MM-DD.",
  });

export const priceCentsSchema = z
  .number()
  .int("O valor deve ser um número inteiro em centavos.")
  .min(0, "O valor não pode ser negativo.")
  .max(100_000_000, "Valor acima do limite permitido.");

export const createPackageSchema = z.object({
  patientId: z.string().trim().min(1, "Selecione um Paciente."),
  totalConsultations: z
    .number()
    .int("Informe uma quantidade inteira de Consultas.")
    .min(1, "O Pacote deve ter ao menos 1 Consulta.")
    .max(200, "O Pacote pode ter no máximo 200 Consultas."),
  totalPriceCents: priceCentsSchema,
  referenceDate: financialIsoDateSchema.optional(),
});

export type CreatePackageInput = z.input<typeof createPackageSchema>;

export const cancelPackageSchema = z
  .object({
    chargeAction: z.enum(["keep", "adjust", "cancel"]),
    adjustedAmountCents: priceCentsSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.chargeAction === "adjust" && data.adjustedAmountCents === undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["adjustedAmountCents"],
        message: "Informe o novo valor da Cobrança ao ajustar.",
      });
    }
  });

export type CancelPackageInput = z.input<typeof cancelPackageSchema>;

export const markChargePaidSchema = z.object({
  paidAt: financialIsoDateSchema.optional(),
});

export type MarkChargePaidInput = z.input<typeof markChargePaidSchema>;

export interface Charge {
  id: string;
  patientId: string;
  origin: ChargeOrigin;
  consultationId: string | null;
  packageId: string | null;
  description: string;
  amountCents: number;
  referenceDate: string;
  status: ChargeStatus;
  paidAt: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PatientPackage {
  id: string;
  patientId: string;
  totalConsultations: number;
  totalPriceCents: number;
  referenceDate: string;
  status: PackageStatus;
  consumedCount: number;
  reservedCount: number;
  allocatedCount: number;
  availableCount: number;
  charge: Charge | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ActivePackageOption {
  id: string;
  patientId: string;
  totalConsultations: number;
  consumedCount: number;
  reservedCount: number;
  availableCount: number;
  referenceDate: string;
}

export interface PatientFinancialOverview {
  patientId: string;
  packages: PatientPackage[];
  activePackages: PatientPackage[];
  totalAvailableSlots: number;
  charges: Charge[];
  pendingCharges: Charge[];
  pendingCount: number;
  pendingTotalCents: number;
}

export type DbOrTx = Pick<
  ReturnType<typeof getDb>,
  "select" | "insert" | "update" | "delete"
>;

export function buildStandaloneChargeDescription(
  type: ConsultationType,
  modality: ConsultationModality,
): string {
  const typeLabel = type === "avaliacao" ? "Avaliação" : "Acompanhamento";
  const modalityLabel =
    modality === "domicilio" ? "Domicílio" : "Consultório";
  return `Consulta (${typeLabel} • ${modalityLabel})`;
}

export function isConsultationConsumingSlot(c: {
  status: string;
  noShowWaived: boolean;
}): boolean {
  return c.status === "realizada" || (c.status === "falta" && !c.noShowWaived);
}

export function isConsultationAllocatingSlot(c: {
  status: string;
  noShowWaived: boolean;
}): boolean {
  return c.status === "agendada" || isConsultationConsumingSlot(c);
}

export function mapChargeRow(
  row: typeof schema.charges.$inferSelect,
): Charge {
  const origin: ChargeOrigin =
    row.origin === "pacote" ? "pacote" : "consulta_avulsa";
  const status: ChargeStatus =
    row.status === "paga"
      ? "paga"
      : row.status === "cancelada"
        ? "cancelada"
        : "pendente";
  return {
    id: row.id,
    patientId: row.patientId,
    origin,
    consultationId: row.consultationId,
    packageId: row.packageId,
    description: row.description,
    amountCents: row.amountCents,
    referenceDate: row.referenceDate,
    status,
    paidAt: row.paidAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function computePackageCounters(
  pkg: typeof schema.packages.$inferSelect,
  linkedConsultations: ReadonlyArray<{
    status: string;
    noShowWaived: boolean;
  }>,
  chargeRow: typeof schema.charges.$inferSelect | null,
): PatientPackage {
  let consumedCount = 0;
  let reservedCount = 0;
  for (const c of linkedConsultations) {
    if (isConsultationConsumingSlot(c)) {
      consumedCount += 1;
    } else if (c.status === "agendada") {
      reservedCount += 1;
    }
  }
  const allocatedCount = consumedCount + reservedCount;
  const availableCount = Math.max(0, pkg.totalConsultations - allocatedCount);
  const status: PackageStatus =
    pkg.status === "concluido"
      ? "concluido"
      : pkg.status === "cancelado"
        ? "cancelado"
        : "ativo";

  return {
    id: pkg.id,
    patientId: pkg.patientId,
    totalConsultations: pkg.totalConsultations,
    totalPriceCents: pkg.totalPriceCents,
    referenceDate: pkg.referenceDate,
    status,
    consumedCount,
    reservedCount,
    allocatedCount,
    availableCount,
    charge: chargeRow ? mapChargeRow(chargeRow) : null,
    createdAt: pkg.createdAt,
    updatedAt: pkg.updatedAt,
  };
}

export async function assertPackageCanAllocate(
  tx: DbOrTx,
  params: {
    packageId: string;
    patientId: string;
    slotsNeeded: number;
    excludeConsultationIds?: string[];
  },
): Promise<typeof schema.packages.$inferSelect> {
  const [pkg] = await tx
    .select()
    .from(schema.packages)
    .where(eq(schema.packages.id, params.packageId))
    .limit(1);

  if (!pkg) {
    throw new Error("Pacote não encontrado.");
  }
  if (pkg.patientId !== params.patientId) {
    throw new Error("O Pacote selecionado pertence a outro Paciente.");
  }
  if (pkg.status === "cancelado") {
    throw new Error("Não é possível vincular Consultas a um Pacote cancelado.");
  }

  const linked = await tx
    .select({
      id: schema.consultations.id,
      status: schema.consultations.status,
      noShowWaived: schema.consultations.noShowWaived,
    })
    .from(schema.consultations)
    .where(eq(schema.consultations.packageId, pkg.id));

  const excludeSet = new Set(params.excludeConsultationIds ?? []);
  let allocated = 0;
  for (const c of linked) {
    if (excludeSet.has(c.id)) continue;
    if (isConsultationAllocatingSlot(c)) {
      allocated += 1;
    }
  }

  const available = pkg.totalConsultations - allocated;
  if (params.slotsNeeded > available) {
    throw new Error(
      available <= 0
        ? "Este Pacote não possui vagas livres disponíveis."
        : `Este Pacote possui apenas ${available} vaga(s) livre(s), mas são necessárias ${params.slotsNeeded}.`,
    );
  }

  return pkg;
}

export async function recalculatePackageStatus(
  tx: DbOrTx,
  packageId: string,
): Promise<PackageStatus | null> {
  const [pkg] = await tx
    .select()
    .from(schema.packages)
    .where(eq(schema.packages.id, packageId))
    .limit(1);

  if (!pkg) return null;
  if (pkg.status === "cancelado") return "cancelado";

  const linked = await tx
    .select({
      status: schema.consultations.status,
      noShowWaived: schema.consultations.noShowWaived,
    })
    .from(schema.consultations)
    .where(eq(schema.consultations.packageId, packageId));

  let consumed = 0;
  for (const c of linked) {
    if (isConsultationConsumingSlot(c)) {
      consumed += 1;
    }
  }

  const nextStatus: PackageStatus =
    consumed >= pkg.totalConsultations ? "concluido" : "ativo";

  if (pkg.status !== nextStatus) {
    await tx
      .update(schema.packages)
      .set({ status: nextStatus, updatedAt: new Date() })
      .where(eq(schema.packages.id, packageId));
  }

  return nextStatus;
}

export async function createStandaloneChargeIfNeeded(
  tx: DbOrTx,
  params: {
    patientId: string;
    consultationId: string;
    type: ConsultationType;
    modality: ConsultationModality;
    priceCents: number;
    referenceDate: string;
  },
): Promise<Charge | null> {
  if (params.priceCents <= 0) return null;

  const now = new Date();
  const [created] = await tx
    .insert(schema.charges)
    .values({
      id: crypto.randomUUID(),
      patientId: params.patientId,
      origin: "consulta_avulsa",
      consultationId: params.consultationId,
      packageId: null,
      description: buildStandaloneChargeDescription(
        params.type,
        params.modality,
      ),
      amountCents: params.priceCents,
      referenceDate: params.referenceDate,
      status: "pendente",
      paidAt: null,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return created ? mapChargeRow(created) : null;
}

export async function syncStandaloneChargeReferenceDate(
  tx: DbOrTx,
  consultationId: string,
  newDate: string,
): Promise<void> {
  await tx
    .update(schema.charges)
    .set({ referenceDate: newDate, updatedAt: new Date() })
    .where(
      and(
        eq(schema.charges.consultationId, consultationId),
        eq(schema.charges.status, "pendente"),
      ),
    );
}

export async function syncStandaloneChargeForStatusChange(
  tx: DbOrTx,
  params: {
    consultation: {
      id: string;
      patientId: string;
      type: ConsultationType;
      modality: ConsultationModality;
      scheduledDate: string;
      packageId: string | null;
      priceCents: number | null;
    };
    nextStatus: "agendada" | "realizada" | "cancelada" | "falta";
    nextNoShowWaived: boolean;
  },
): Promise<{ financialWarning: string | null }> {
  if (params.consultation.packageId) {
    return { financialWarning: null };
  }

  const [existingCharge] = await tx
    .select()
    .from(schema.charges)
    .where(eq(schema.charges.consultationId, params.consultation.id))
    .limit(1);

  const shouldCancelCharge =
    params.nextStatus === "cancelada" ||
    (params.nextStatus === "falta" && params.nextNoShowWaived);

  if (shouldCancelCharge) {
    if (!existingCharge) {
      return { financialWarning: null };
    }
    if (existingCharge.status === "paga") {
      return { financialWarning: PAID_CHARGE_WARNING_MESSAGE };
    }
    if (existingCharge.status === "pendente") {
      await tx
        .update(schema.charges)
        .set({ status: "cancelada", updatedAt: new Date() })
        .where(eq(schema.charges.id, existingCharge.id));
    }
    return { financialWarning: null };
  }

  // Billable status: agendada, realizada, or charged falta
  if (existingCharge) {
    if (existingCharge.status === "cancelada") {
      await tx
        .update(schema.charges)
        .set({
          status: "pendente",
          referenceDate: params.consultation.scheduledDate,
          updatedAt: new Date(),
        })
        .where(eq(schema.charges.id, existingCharge.id));
    }
    return { financialWarning: null };
  }

  const priceCents = params.consultation.priceCents ?? 0;
  if (priceCents > 0) {
    await createStandaloneChargeIfNeeded(tx, {
      patientId: params.consultation.patientId,
      consultationId: params.consultation.id,
      type: params.consultation.type,
      modality: params.consultation.modality,
      priceCents,
      referenceDate: params.consultation.scheduledDate,
    });
  }

  return { financialWarning: null };
}

export async function switchConsultationBillingTx(
  tx: DbOrTx,
  params: {
    consultation: {
      id: string;
      patientId: string;
      status: string;
      noShowWaived: boolean;
      packageId: string | null;
      priceCents: number | null;
    };
    nextPatientId: string;
    nextPackageId: string | null;
    nextPriceCents: number | null;
    nextType: ConsultationType;
    nextModality: ConsultationModality;
    nextScheduledDate: string;
  },
): Promise<{ packageId: string | null; priceCents: number | null }> {
  const [existingCharge] = await tx
    .select()
    .from(schema.charges)
    .where(eq(schema.charges.consultationId, params.consultation.id))
    .limit(1);

  const packageChanged = params.consultation.packageId !== params.nextPackageId;
  const patientChanged = params.consultation.patientId !== params.nextPatientId;

  if (existingCharge && existingCharge.status === "paga") {
    if (packageChanged || patientChanged) {
      throw new Error(
        "Não é possível alterar o vínculo financeiro de uma Consulta cuja Cobrança avulsa já está paga.",
      );
    }
    if (
      params.nextPriceCents !== null &&
      params.nextPriceCents !== existingCharge.amountCents
    ) {
      throw new Error(
        "Não é possível alterar o valor de uma Consulta cuja Cobrança avulsa já está paga.",
      );
    }
    return {
      packageId: null,
      priceCents: existingCharge.amountCents,
    };
  }

  const allocatesSlot = isConsultationAllocatingSlot({
    status: params.consultation.status,
    noShowWaived: params.consultation.noShowWaived,
  });

  // Switching into or staying in a Package
  if (params.nextPackageId) {
    if (allocatesSlot) {
      await assertPackageCanAllocate(tx, {
        packageId: params.nextPackageId,
        patientId: params.nextPatientId,
        slotsNeeded: 1,
        excludeConsultationIds: [params.consultation.id],
      });
    } else {
      await assertPackageCanAllocate(tx, {
        packageId: params.nextPackageId,
        patientId: params.nextPatientId,
        slotsNeeded: 0,
        excludeConsultationIds: [params.consultation.id],
      });
    }

    if (existingCharge) {
      await tx
        .delete(schema.charges)
        .where(eq(schema.charges.id, existingCharge.id));
    }

    return { packageId: params.nextPackageId, priceCents: null };
  }

  // Standalone (avulsa)
  const resolvedPrice = params.nextPriceCents ?? params.consultation.priceCents ?? 0;

  if (resolvedPrice <= 0) {
    if (existingCharge) {
      await tx
        .delete(schema.charges)
        .where(eq(schema.charges.id, existingCharge.id));
    }
    return { packageId: null, priceCents: 0 };
  }

  const description = buildStandaloneChargeDescription(
    params.nextType,
    params.nextModality,
  );

  if (existingCharge) {
    await tx
      .update(schema.charges)
      .set({
        patientId: params.nextPatientId,
        amountCents: resolvedPrice,
        description,
        referenceDate:
          existingCharge.status === "pendente"
            ? params.nextScheduledDate
            : existingCharge.referenceDate,
        updatedAt: new Date(),
      })
      .where(eq(schema.charges.id, existingCharge.id));
  } else if (allocatesSlot) {
    await createStandaloneChargeIfNeeded(tx, {
      patientId: params.nextPatientId,
      consultationId: params.consultation.id,
      type: params.nextType,
      modality: params.nextModality,
      priceCents: resolvedPrice,
      referenceDate: params.nextScheduledDate,
    });
  }

  return { packageId: null, priceCents: resolvedPrice };
}

export async function createPackage(
  input: CreatePackageInput,
): Promise<PatientPackage> {
  const parsed = createPackageSchema.parse(input);
  const referenceDate = parsed.referenceDate ?? getTodayIsoDate();
  const db = getDb();

  const [patient] = await db
    .select({ id: schema.patients.id })
    .from(schema.patients)
    .where(eq(schema.patients.id, parsed.patientId))
    .limit(1);

  if (!patient) {
    throw new Error("Paciente não encontrado.");
  }

  const now = new Date();
  const packageId = crypto.randomUUID();

  const { createdPkg, createdCharge } = await db.transaction(async (tx) => {
    const [pkg] = await tx
      .insert(schema.packages)
      .values({
        id: packageId,
        patientId: parsed.patientId,
        totalConsultations: parsed.totalConsultations,
        totalPriceCents: parsed.totalPriceCents,
        referenceDate,
        status: "ativo",
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (!pkg) {
      throw new Error("Não foi possível contratar o Pacote.");
    }

    const [charge] = await tx
      .insert(schema.charges)
      .values({
        id: crypto.randomUUID(),
        patientId: parsed.patientId,
        origin: "pacote",
        consultationId: null,
        packageId: pkg.id,
        description:
          parsed.totalConsultations === 1
            ? "Pacote de 1 Consulta"
            : `Pacote de ${parsed.totalConsultations} Consultas`,
        amountCents: parsed.totalPriceCents,
        referenceDate,
        status: "pendente",
        paidAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return { createdPkg: pkg, createdCharge: charge ?? null };
  });

  return computePackageCounters(createdPkg, [], createdCharge);
}

export async function cancelPackage(
  id: string,
  input: CancelPackageInput,
): Promise<PatientPackage> {
  const parsed = cancelPackageSchema.parse(input);
  const db = getDb();

  const [existing] = await db
    .select()
    .from(schema.packages)
    .where(eq(schema.packages.id, id))
    .limit(1);

  if (!existing) {
    throw new Error("Pacote não encontrado.");
  }
  if (existing.status !== "ativo") {
    throw new Error("Apenas Pacotes ativos podem ser cancelados manualmente.");
  }

  const now = new Date();

  const { updatedPkg, updatedCharge, linkedConsultations } =
    await db.transaction(async (tx) => {
      const [pkg] = await tx
        .update(schema.packages)
        .set({ status: "cancelado", updatedAt: now })
        .where(eq(schema.packages.id, id))
        .returning();

      const [existingCharge] = await tx
        .select()
        .from(schema.charges)
        .where(eq(schema.charges.packageId, id))
        .limit(1);

      let charge = existingCharge ?? null;

      if (existingCharge) {
        if (parsed.chargeAction === "cancel") {
          const [cancelled] = await tx
            .update(schema.charges)
            .set({ status: "cancelada", paidAt: null, updatedAt: now })
            .where(eq(schema.charges.id, existingCharge.id))
            .returning();
          charge = cancelled ?? existingCharge;
        } else if (
          parsed.chargeAction === "adjust" &&
          parsed.adjustedAmountCents !== undefined
        ) {
          const [adjusted] = await tx
            .update(schema.charges)
            .set({ amountCents: parsed.adjustedAmountCents, updatedAt: now })
            .where(eq(schema.charges.id, existingCharge.id))
            .returning();
          charge = adjusted ?? existingCharge;
        }
      }

      const linked = await tx
        .select({
          status: schema.consultations.status,
          noShowWaived: schema.consultations.noShowWaived,
        })
        .from(schema.consultations)
        .where(eq(schema.consultations.packageId, id));

      return {
        updatedPkg: pkg!,
        updatedCharge: charge,
        linkedConsultations: linked,
      };
    });

  return computePackageCounters(updatedPkg, linkedConsultations, updatedCharge);
}

export async function markChargePaid(
  id: string,
  input?: MarkChargePaidInput,
): Promise<Charge> {
  const parsed = markChargePaidSchema.parse(input ?? {});
  const paidAt = parsed.paidAt ?? getTodayIsoDate();
  const db = getDb();

  const [existing] = await db
    .select()
    .from(schema.charges)
    .where(eq(schema.charges.id, id))
    .limit(1);

  if (!existing) {
    throw new Error("Cobrança não encontrada.");
  }
  if (existing.status === "cancelada") {
    throw new Error("Não é possível quitar uma Cobrança cancelada.");
  }

  const [updated] = await db
    .update(schema.charges)
    .set({
      status: "paga",
      paidAt,
      updatedAt: new Date(),
    })
    .where(eq(schema.charges.id, id))
    .returning();

  if (!updated) {
    throw new Error("Não foi possível quitar a Cobrança.");
  }

  return mapChargeRow(updated);
}

export async function revertChargeToPending(id: string): Promise<Charge> {
  const db = getDb();

  const [existing] = await db
    .select()
    .from(schema.charges)
    .where(eq(schema.charges.id, id))
    .limit(1);

  if (!existing) {
    throw new Error("Cobrança não encontrada.");
  }
  if (existing.status !== "paga") {
    throw new Error("Apenas Cobranças pagas podem ser revertidas para pendente.");
  }

  const [updated] = await db
    .update(schema.charges)
    .set({
      status: "pendente",
      paidAt: null,
      updatedAt: new Date(),
    })
    .where(eq(schema.charges.id, id))
    .returning();

  if (!updated) {
    throw new Error("Não foi possível reverter a Cobrança.");
  }

  return mapChargeRow(updated);
}

export async function getPatientFinancialOverview(
  patientId: string,
): Promise<PatientFinancialOverview> {
  const db = getDb();

  const [packageRows, chargeRows, consultationRows] = await Promise.all([
    db
      .select()
      .from(schema.packages)
      .where(eq(schema.packages.patientId, patientId))
      .orderBy(desc(schema.packages.referenceDate), desc(schema.packages.createdAt)),
    db
      .select()
      .from(schema.charges)
      .where(eq(schema.charges.patientId, patientId))
      .orderBy(desc(schema.charges.referenceDate), desc(schema.charges.createdAt)),
    db
      .select({
        packageId: schema.consultations.packageId,
        status: schema.consultations.status,
        noShowWaived: schema.consultations.noShowWaived,
      })
      .from(schema.consultations)
      .where(eq(schema.consultations.patientId, patientId)),
  ]);

  const chargeByPackageId = new Map<
    string,
    typeof schema.charges.$inferSelect
  >();
  for (const ch of chargeRows) {
    if (ch.packageId) {
      chargeByPackageId.set(ch.packageId, ch);
    }
  }

  const consultationsByPackageId = new Map<
    string,
    { status: string; noShowWaived: boolean }[]
  >();
  for (const c of consultationRows) {
    if (!c.packageId) continue;
    const list = consultationsByPackageId.get(c.packageId) ?? [];
    list.push({ status: c.status, noShowWaived: c.noShowWaived });
    consultationsByPackageId.set(c.packageId, list);
  }

  const mappedPackages = packageRows.map((pkg) =>
    computePackageCounters(
      pkg,
      consultationsByPackageId.get(pkg.id) ?? [],
      chargeByPackageId.get(pkg.id) ?? null,
    ),
  );

  const activePackages = mappedPackages.filter((p) => p.status === "ativo");
  const totalAvailableSlots = activePackages.reduce(
    (sum, p) => sum + p.availableCount,
    0,
  );

  const mappedCharges = chargeRows.map(mapChargeRow);
  const pendingCharges = mappedCharges.filter((c) => c.status === "pendente");
  const pendingTotalCents = pendingCharges.reduce(
    (sum, c) => sum + c.amountCents,
    0,
  );

  return {
    patientId,
    packages: mappedPackages,
    activePackages,
    totalAvailableSlots,
    charges: mappedCharges,
    pendingCharges,
    pendingCount: pendingCharges.length,
    pendingTotalCents,
  };
}

export async function listActivePackagesByPatientIds(
  patientIds: string[],
): Promise<Record<string, ActivePackageOption[]>> {
  const uniqueIds = Array.from(new Set(patientIds.filter(Boolean)));
  if (uniqueIds.length === 0) return {};

  const db = getDb();
  const activePkgRows = await db
    .select()
    .from(schema.packages)
    .where(
      and(
        inArray(schema.packages.patientId, uniqueIds),
        eq(schema.packages.status, "ativo"),
      ),
    )
    .orderBy(desc(schema.packages.referenceDate), desc(schema.packages.createdAt));

  if (activePkgRows.length === 0) return {};

  const pkgIds = activePkgRows.map((p) => p.id);
  const linkedConsultations = await db
    .select({
      packageId: schema.consultations.packageId,
      status: schema.consultations.status,
      noShowWaived: schema.consultations.noShowWaived,
    })
    .from(schema.consultations)
    .where(inArray(schema.consultations.packageId, pkgIds));

  const byPkg = new Map<string, { status: string; noShowWaived: boolean }[]>();
  for (const c of linkedConsultations) {
    if (!c.packageId) continue;
    const list = byPkg.get(c.packageId) ?? [];
    list.push({ status: c.status, noShowWaived: c.noShowWaived });
    byPkg.set(c.packageId, list);
  }

  const result: Record<string, ActivePackageOption[]> = {};
  for (const pkg of activePkgRows) {
    const computed = computePackageCounters(pkg, byPkg.get(pkg.id) ?? [], null);
    const list = result[pkg.patientId] ?? [];
    list.push({
      id: computed.id,
      patientId: computed.patientId,
      totalConsultations: computed.totalConsultations,
      consumedCount: computed.consumedCount,
      reservedCount: computed.reservedCount,
      availableCount: computed.availableCount,
      referenceDate: computed.referenceDate,
    });
    result[pkg.patientId] = list;
  }

  return result;
}
