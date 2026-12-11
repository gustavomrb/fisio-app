import { and, desc, eq, inArray, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type {
  ConsultationModality,
  ConsultationType,
} from "@/lib/clinic-identity";
import { computeEndTime } from "@/lib/schedule";

export interface PendingClinicalItem {
  consultationId: string;
  patientId: string;
  patientName: string;
  type: ConsultationType;
  modality: ConsultationModality;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  requiredRecordType: "avaliacao" | "evolucao";
}

export interface PendingFinancialItem {
  chargeId: string;
  consultationId: string;
  patientId: string;
  patientName: string;
  consultationStatus: "realizada" | "falta";
  consultationType: ConsultationType;
  modality: ConsultationModality;
  scheduledDate: string;
  startTime: string;
  description: string;
  amountCents: number;
  referenceDate: string;
}

export interface GlobalPendenciesSummary {
  totalCount: number;
  clinicalCount: number;
  financialCount: number;
  financialTotalCents: number;
  clinical: PendingClinicalItem[];
  financial: PendingFinancialItem[];
}

export async function getGlobalPendencies(): Promise<GlobalPendenciesSummary> {
  const db = getDb();

  const [realizedConsultations, pendingChargeRows] = await Promise.all([
    db
      .select({
        id: schema.consultations.id,
        patientId: schema.consultations.patientId,
        patientName: schema.patients.name,
        type: schema.consultations.type,
        modality: schema.consultations.modality,
        scheduledDate: schema.consultations.scheduledDate,
        startTime: schema.consultations.startTime,
        durationMinutes: schema.consultations.durationMinutes,
      })
      .from(schema.consultations)
      .innerJoin(
        schema.patients,
        eq(schema.consultations.patientId, schema.patients.id),
      )
      .where(eq(schema.consultations.status, "realizada"))
      .orderBy(
        desc(schema.consultations.scheduledDate),
        desc(schema.consultations.startTime),
        desc(schema.consultations.createdAt),
      ),
    db
      .select({
        chargeId: schema.charges.id,
        consultationId: schema.consultations.id,
        patientId: schema.charges.patientId,
        patientName: schema.patients.name,
        consultationStatus: schema.consultations.status,
        consultationType: schema.consultations.type,
        modality: schema.consultations.modality,
        scheduledDate: schema.consultations.scheduledDate,
        startTime: schema.consultations.startTime,
        description: schema.charges.description,
        amountCents: schema.charges.amountCents,
        referenceDate: schema.charges.referenceDate,
      })
      .from(schema.charges)
      .innerJoin(
        schema.consultations,
        eq(schema.charges.consultationId, schema.consultations.id),
      )
      .innerJoin(
        schema.patients,
        eq(schema.charges.patientId, schema.patients.id),
      )
      .where(
        and(
          eq(schema.charges.status, "pendente"),
          eq(schema.charges.origin, "consulta_avulsa"),
          or(
            eq(schema.consultations.status, "realizada"),
            and(
              eq(schema.consultations.status, "falta"),
              eq(schema.consultations.noShowWaived, false),
            ),
          ),
        ),
      )
      .orderBy(
        desc(schema.charges.referenceDate),
        desc(schema.consultations.startTime),
        desc(schema.charges.createdAt),
      ),
  ]);

  let clinical: PendingClinicalItem[] = [];

  if (realizedConsultations.length > 0) {
    const realizedIds = realizedConsultations.map((c) => c.id);
    const [linkedAssessments, linkedEvolutions] = await Promise.all([
      db
        .select({ consultationId: schema.clinicalAssessments.consultationId })
        .from(schema.clinicalAssessments)
        .where(inArray(schema.clinicalAssessments.consultationId, realizedIds)),
      db
        .select({ consultationId: schema.clinicalEvolutions.consultationId })
        .from(schema.clinicalEvolutions)
        .where(inArray(schema.clinicalEvolutions.consultationId, realizedIds)),
    ]);

    const assessmentIds = new Set(
      linkedAssessments
        .map((r) => r.consultationId)
        .filter((id): id is string => Boolean(id)),
    );
    const evolutionIds = new Set(linkedEvolutions.map((r) => r.consultationId));

    clinical = realizedConsultations
      .filter((c) => {
        if (c.type === "avaliacao") {
          return !assessmentIds.has(c.id);
        }
        return !evolutionIds.has(c.id);
      })
      .map((c) => {
        const type: ConsultationType =
          c.type === "avaliacao" ? "avaliacao" : "acompanhamento";
        const modality: ConsultationModality =
          c.modality === "domicilio" ? "domicilio" : "consultorio";
        return {
          consultationId: c.id,
          patientId: c.patientId,
          patientName: c.patientName,
          type,
          modality,
          scheduledDate: c.scheduledDate,
          startTime: c.startTime,
          endTime: computeEndTime(c.startTime, c.durationMinutes),
          requiredRecordType: type === "avaliacao" ? "avaliacao" : "evolucao",
        };
      });
  }

  const financial: PendingFinancialItem[] = pendingChargeRows.map((row) => ({
    chargeId: row.chargeId,
    consultationId: row.consultationId,
    patientId: row.patientId,
    patientName: row.patientName,
    consultationStatus:
      row.consultationStatus === "falta" ? "falta" : "realizada",
    consultationType:
      row.consultationType === "avaliacao" ? "avaliacao" : "acompanhamento",
    modality: row.modality === "domicilio" ? "domicilio" : "consultorio",
    scheduledDate: row.scheduledDate,
    startTime: row.startTime,
    description: row.description,
    amountCents: row.amountCents,
    referenceDate: row.referenceDate,
  }));

  const financialTotalCents = financial.reduce(
    (sum, item) => sum + item.amountCents,
    0,
  );

  return {
    totalCount: clinical.length + financial.length,
    clinicalCount: clinical.length,
    financialCount: financial.length,
    financialTotalCents,
    clinical,
    financial,
  };
}
