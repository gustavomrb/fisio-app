import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  createConsultation,
  updateConsultationStatus,
} from "@/services/consultations";
import {
  createPackage,
  getPatientFinancialOverview,
  markChargePaid,
} from "@/services/financial";
import {
  createAssessment,
  createEvolution,
} from "@/services/medical-records";
import { createPatient } from "@/services/patients";
import { getGlobalPendencies } from "@/services/pendencies";
import { closeDb, resetTestDatabase } from "@/test/db";

describe("Serviço de Pendências Globais (Clínicas + Financeiras)", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("agrega Consultas realizadas sem registro clínico e Cobranças pendentes de Consultas realizadas ou falta cobrada", async () => {
    const ana = await createPatient({ name: "Ana Paula" });
    const bruno = await createPatient({ name: "Bruno Lima" });

    // 1. Consulta futura agendada (avulsa) -> NÃO entra em clínicas nem financeiras
    await createConsultation({
      patientId: ana.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-06-25",
      startTime: "09:00",
      priceCents: 15000,
    });

    // 2. Avaliação realizada (avulsa R$ 200) sem Avaliação e sem pagamento -> entra nas DUAS listas
    const evalConsult = await createConsultation({
      patientId: ana.id,
      type: "avaliacao",
      modality: "consultorio",
      scheduledDate: "2026-06-10",
      startTime: "10:00",
      priceCents: 20000,
    });
    await updateConsultationStatus(evalConsult.id, { status: "realizada" });

    // 3. Acompanhamento realizado (em Pacote) sem Evolução -> entra só em clínicas
    const pkg = await createPackage({
      patientId: bruno.id,
      totalConsultations: 4,
      totalPriceCents: 50000,
      referenceDate: "2026-06-01",
    });
    const pkgConsult = await createConsultation({
      patientId: bruno.id,
      type: "acompanhamento",
      modality: "domicilio",
      scheduledDate: "2026-06-12",
      startTime: "14:00",
      packageId: pkg.id,
    });
    await updateConsultationStatus(pkgConsult.id, { status: "realizada" });

    // 4. Falta cobrada (avulsa R$ 150) -> NÃO entra em clínicas, MAS entra em financeiras
    const chargedNoShow = await createConsultation({
      patientId: bruno.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-06-14",
      startTime: "16:00",
      priceCents: 15000,
    });
    await updateConsultationStatus(chargedNoShow.id, {
      status: "falta",
      noShowWaived: false,
    });

    // 5. Falta abonada (avulsa R$ 150) -> NÃO entra em clínicas nem financeiras
    const waivedNoShow = await createConsultation({
      patientId: bruno.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-06-15",
      startTime: "16:00",
      priceCents: 15000,
    });
    await updateConsultationStatus(waivedNoShow.id, {
      status: "falta",
      noShowWaived: true,
    });

    // 6. Acompanhamento realizado com Evolução e Cobrança já paga -> NÃO entra em nenhuma
    const completeConsult = await createConsultation({
      patientId: ana.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-06-08",
      startTime: "08:00",
      priceCents: 12000,
    });
    await updateConsultationStatus(completeConsult.id, { status: "realizada" });
    await createEvolution({
      consultationId: completeConsult.id,
      content: "Paciente evoluiu bem na mobilidade.",
    });
    const anaOverview = await getPatientFinancialOverview(ana.id);
    const completeCharge = anaOverview.charges.find(
      (c) => c.consultationId === completeConsult.id,
    )!;
    await markChargePaid(completeCharge.id, { paidAt: "2026-06-08" });

    // Verificação inicial da agregação global
    let summary = await getGlobalPendencies();
    expect(summary.clinicalCount).toBe(2);
    expect(summary.financialCount).toBe(2);
    expect(summary.totalCount).toBe(4);
    expect(summary.financialTotalCents).toBe(35000); // 20000 + 15000

    expect(
      summary.clinical.map((item) => ({
        consultationId: item.consultationId,
        requiredRecordType: item.requiredRecordType,
        patientName: item.patientName,
      })),
    ).toEqual([
      {
        consultationId: pkgConsult.id,
        requiredRecordType: "evolucao",
        patientName: "Bruno Lima",
      },
      {
        consultationId: evalConsult.id,
        requiredRecordType: "avaliacao",
        patientName: "Ana Paula",
      },
    ]);

    expect(
      summary.financial.map((item) => ({
        consultationId: item.consultationId,
        consultationStatus: item.consultationStatus,
        amountCents: item.amountCents,
        patientName: item.patientName,
      })),
    ).toEqual([
      {
        consultationId: chargedNoShow.id,
        consultationStatus: "falta",
        amountCents: 15000,
        patientName: "Bruno Lima",
      },
      {
        consultationId: evalConsult.id,
        consultationStatus: "realizada",
        amountCents: 20000,
        patientName: "Ana Paula",
      },
    ]);

    // Registrar Avaliação e quitar a Cobrança da falta cobrada reduz as pendências
    await createAssessment({
      patientId: ana.id,
      consultationId: evalConsult.id,
      assessmentDate: "2026-06-10",
      content: "Avaliação postural completa.",
    });
    const chargedNoShowItem = summary.financial.find(
      (item) => item.consultationId === chargedNoShow.id,
    )!;
    await markChargePaid(chargedNoShowItem.chargeId, { paidAt: "2026-06-15" });

    summary = await getGlobalPendencies();
    expect(summary.clinicalCount).toBe(1);
    expect(summary.financialCount).toBe(1);
    expect(summary.totalCount).toBe(2);
    expect(summary.financialTotalCents).toBe(20000);
  });
});
