import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  createConsultation,
  rescheduleConsultation,
  updateConsultation,
  updateConsultationStatus,
} from "@/services/consultations";
import {
  cancelPackage,
  createPackage,
  exportChargesCsv,
  getMonthlyFinancialPanel,
  getPatientFinancialOverview,
  markChargePaid,
  revertChargeToPending,
} from "@/services/financial";
import { createPatient } from "@/services/patients";
import {
  cancelConsultationSeries,
  createWeeklyRecurrence,
  rescheduleConsultationSeries,
  updateConsultationSeries,
} from "@/services/recurrences";
import { closeDb, resetTestDatabase } from "@/test/db";

describe("Serviço Financeiro (Pacotes, Cobranças e Regras nas Consultas)", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("contrata múltiplos Pacotes ativos com Cobrança única, reserva vagas, bloqueia excedente, conclui automaticamente e reabre ao reverter", async () => {
    const patient = await createPatient({ name: "Ana Paula" });

    const pkg1 = await createPackage({
      patientId: patient.id,
      totalConsultations: 2,
      totalPriceCents: 30000,
      referenceDate: "2026-06-01",
    });
    const pkg2 = await createPackage({
      patientId: patient.id,
      totalConsultations: 5,
      totalPriceCents: 70000,
      referenceDate: "2026-06-02",
    });

    expect(pkg1.status).toBe("ativo");
    expect(pkg1.availableCount).toBe(2);
    expect(pkg1.charge?.origin).toBe("pacote");
    expect(pkg1.charge?.amountCents).toBe(30000);
    expect(pkg1.charge?.status).toBe("pendente");
    expect(pkg2.status).toBe("ativo");

    // Agendar 2 Consultas vinculadas ao pkg1 reserva todas as vagas (sem gerar Cobrança avulsa)
    const c1 = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-06-03",
      startTime: "09:00",
      packageId: pkg1.id,
    });
    const c2 = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-06-05",
      startTime: "09:00",
      packageId: pkg1.id,
    });

    // 3ª Consulta no mesmo Pacote deve ser bloqueada
    await expect(
      createConsultation({
        patientId: patient.id,
        type: "acompanhamento",
        modality: "consultorio",
        scheduledDate: "2026-06-08",
        startTime: "09:00",
        packageId: pkg1.id,
      }),
    ).rejects.toThrow(/vaga/i);

    let overview = await getPatientFinancialOverview(patient.id);
    // Apenas as 2 Cobranças dos 2 Pacotes (nenhuma Cobrança avulsa)
    expect(overview.charges).toHaveLength(2);
    const p1State = overview.packages.find((p) => p.id === pkg1.id);
    expect(p1State?.reservedCount).toBe(2);
    expect(p1State?.consumedCount).toBe(0);
    expect(p1State?.availableCount).toBe(0);
    expect(p1State?.status).toBe("ativo");

    // Consumir ambas (1 realizada + 1 falta cobrada) => Pacote passa a concluído
    await updateConsultationStatus(c1.id, { status: "realizada" });
    await updateConsultationStatus(c2.id, { status: "falta" });

    overview = await getPatientFinancialOverview(patient.id);
    expect(overview.packages.find((p) => p.id === pkg1.id)?.status).toBe(
      "concluido",
    );

    // Abonar a falta => libera 1 vaga e Pacote volta automaticamente para ativo
    await updateConsultationStatus(c2.id, {
      status: "falta",
      noShowWaived: true,
    });

    overview = await getPatientFinancialOverview(patient.id);
    const reopened = overview.packages.find((p) => p.id === pkg1.id);
    expect(reopened?.status).toBe("ativo");
    expect(reopened?.consumedCount).toBe(1);
    expect(reopened?.availableCount).toBe(1);
  });

  it("gera Cobrança avulsa apenas quando valor > R$ 0,00, sincroniza data na remarcação e permite alternância avulsa ↔ Pacote", async () => {
    const patient = await createPatient({ name: "Bruno Ferreira" });

    // Cortesia R$ 0,00 não gera Cobrança
    const courtesy = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-06-04",
      startTime: "10:00",
      priceCents: 0,
    });
    expect(courtesy.priceCents).toBe(0);

    let overview = await getPatientFinancialOverview(patient.id);
    expect(overview.charges).toHaveLength(0);

    // Consulta avulsa com valor > 0 gera Cobrança pendente com referenceDate = scheduledDate
    const paidSingle = await createConsultation({
      patientId: patient.id,
      type: "avaliacao",
      modality: "domicilio",
      scheduledDate: "2026-06-05",
      startTime: "14:00",
      priceCents: 18000,
    });

    overview = await getPatientFinancialOverview(patient.id);
    expect(overview.charges).toHaveLength(1);
    expect(overview.charges[0]?.origin).toBe("consulta_avulsa");
    expect(overview.charges[0]?.amountCents).toBe(18000);
    expect(overview.charges[0]?.referenceDate).toBe("2026-06-05");

    // Remarcação in-place preserva vínculo e sincroniza data de referência da Cobrança pendente
    await rescheduleConsultation(paidSingle.id, {
      scheduledDate: "2026-06-12",
      startTime: "15:00",
    });

    overview = await getPatientFinancialOverview(patient.id);
    expect(overview.charges[0]?.referenceDate).toBe("2026-06-12");

    // Alternância avulsa -> Pacote remove Cobrança avulsa pendente e reserva vaga
    const pkg = await createPackage({
      patientId: patient.id,
      totalConsultations: 4,
      totalPriceCents: 60000,
      referenceDate: "2026-06-05",
    });

    await updateConsultation(paidSingle.id, {
      patientId: patient.id,
      type: "avaliacao",
      modality: "domicilio",
      scheduledDate: "2026-06-12",
      startTime: "15:00",
      durationMinutes: paidSingle.durationMinutes,
      packageId: pkg.id,
    });

    overview = await getPatientFinancialOverview(patient.id);
    expect(
      overview.charges.filter((c) => c.origin === "consulta_avulsa"),
    ).toHaveLength(0);
    expect(overview.packages[0]?.reservedCount).toBe(1);

    // Alternância Pacote -> avulsa libera vaga e cria Cobrança avulsa
    await updateConsultation(paidSingle.id, {
      patientId: patient.id,
      type: "avaliacao",
      modality: "domicilio",
      scheduledDate: "2026-06-12",
      startTime: "15:00",
      durationMinutes: paidSingle.durationMinutes,
      packageId: null,
      priceCents: 19000,
    });

    overview = await getPatientFinancialOverview(patient.id);
    expect(overview.packages[0]?.reservedCount).toBe(0);
    const avulsaCharge = overview.charges.find(
      (c) => c.origin === "consulta_avulsa",
    );
    expect(avulsaCharge?.amountCents).toBe(19000);

    // Após quitar Cobrança avulsa, alternância para Pacote é bloqueada
    await markChargePaid(avulsaCharge!.id, { paidAt: "2026-06-10" });
    await expect(
      updateConsultation(paidSingle.id, {
        patientId: patient.id,
        type: "avaliacao",
        modality: "domicilio",
        scheduledDate: "2026-06-12",
        startTime: "15:00",
        durationMinutes: paidSingle.durationMinutes,
        packageId: pkg.id,
      }),
    ).rejects.toThrow(/paga/i);
  });

  it("trata desfechos financeiros: cancelada em série libera vagas/cancela pendentes; falta abonada com Cobrança já paga retorna aviso explícito sem alterar", async () => {
    const patient = await createPatient({ name: "Camila Rocha" });

    const pkg = await createPackage({
      patientId: patient.id,
      totalConsultations: 3,
      totalPriceCents: 45000,
      referenceDate: "2026-06-01",
    });

    // Recorrência vinculada ao Pacote reserva 3 vagas
    const rec = await createWeeklyRecurrence({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      startDate: "2026-06-01",
      endType: "count",
      occurrenceCount: 3,
      weekdayRules: [{ weekday: 0, startTime: "09:00", durationMinutes: 50 }],
      packageId: pkg.id,
    });

    let overview = await getPatientFinancialOverview(patient.id);
    expect(overview.packages[0]?.reservedCount).toBe(3);

    // Cancelar "esta e as próximas" a partir da 2ª Consulta libera 2 vagas
    await cancelConsultationSeries(rec.consultations[1].id, {
      scope: "this_and_following",
    });

    overview = await getPatientFinancialOverview(patient.id);
    expect(overview.packages[0]?.reservedCount).toBe(1);
    expect(overview.packages[0]?.availableCount).toBe(2);

    // Consulta avulsa pendente cancelada => Cobrança cancelada automaticamente
    const pendingSingle = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-06-02",
      startTime: "11:00",
      priceCents: 15000,
    });
    await updateConsultationStatus(pendingSingle.id, { status: "cancelada" });

    overview = await getPatientFinancialOverview(patient.id);
    const cancelledCharge = overview.charges.find(
      (c) => c.consultationId === pendingSingle.id,
    );
    expect(cancelledCharge?.status).toBe("cancelada");

    // Consulta avulsa já paga => cancelar ou abonar falta NÃO altera Cobrança e retorna financialWarning
    const paidSingle = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-06-03",
      startTime: "11:00",
      priceCents: 16000,
    });

    overview = await getPatientFinancialOverview(patient.id);
    const paidCharge = overview.charges.find(
      (c) => c.consultationId === paidSingle.id,
    );
    await markChargePaid(paidCharge!.id, { paidAt: "2026-06-03" });

    const cancelledPaid = await updateConsultationStatus(paidSingle.id, {
      status: "cancelada",
    });
    expect(cancelledPaid.financialWarning).toBeTruthy();

    const waivedPaid = await updateConsultationStatus(paidSingle.id, {
      status: "falta",
      noShowWaived: true,
    });
    expect(waivedPaid.financialWarning).toBeTruthy();

    overview = await getPatientFinancialOverview(patient.id);
    expect(
      overview.charges.find((c) => c.id === paidCharge!.id)?.status,
    ).toBe("paga");

    // Remarcação em série de Consultas avulsas sincroniza datas das Cobranças pendentes
    const avulsaRec = await createWeeklyRecurrence({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      startDate: "2026-06-10",
      endType: "count",
      occurrenceCount: 2,
      weekdayRules: [{ weekday: 2, startTime: "16:00", durationMinutes: 50 }],
      priceCents: 12000,
    });
    const rescheduledSeries = await rescheduleConsultationSeries(
      avulsaRec.consultations[0].id,
      {
        scheduledDate: "2026-06-11",
        startTime: "16:00",
        scope: "this_and_following",
      },
    );
    expect(rescheduledSeries.consultation.chargeStatus).toBe("pendente");

    overview = await getPatientFinancialOverview(patient.id);
    const recCharges = overview.charges
      .filter((c) =>
        avulsaRec.consultations.some((rc) => rc.id === c.consultationId),
      )
      .map((c) => c.referenceDate)
      .sort();
    expect(recCharges).toEqual(["2026-06-11", "2026-06-18"]);

    // Edição em série ("esta e as próximas") migrando avulsas para o Pacote (que tem 2 vagas livres)
    await updateConsultationSeries(avulsaRec.consultations[0].id, {
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-06-11",
      startTime: "16:00",
      durationMinutes: 50,
      packageId: pkg.id,
      scope: "this_and_following",
    });

    overview = await getPatientFinancialOverview(patient.id);
    expect(overview.packages[0]?.reservedCount).toBe(3);
    expect(
      overview.charges.filter((c) =>
        avulsaRec.consultations.some((rc) => rc.id === c.consultationId),
      ),
    ).toHaveLength(0);
  });

  it("permite cancelamento manual de Pacote ativo (ajustando ou cancelando Cobrança) e quitação/reversão de Cobrança", async () => {
    const patient = await createPatient({ name: "Diego Martins" });

    const pkgAdjust = await createPackage({
      patientId: patient.id,
      totalConsultations: 10,
      totalPriceCents: 100000,
      referenceDate: "2026-06-01",
    });
    const cancelledAdjusted = await cancelPackage(pkgAdjust.id, {
      chargeAction: "adjust",
      adjustedAmountCents: 40000,
    });
    expect(cancelledAdjusted.status).toBe("cancelado");
    expect(cancelledAdjusted.charge?.amountCents).toBe(40000);
    expect(cancelledAdjusted.charge?.status).toBe("pendente");

    // Quitação em 1 toque e reversão para pendente
    const paid = await markChargePaid(cancelledAdjusted.charge!.id, {
      paidAt: "2026-06-05",
    });
    expect(paid.status).toBe("paga");
    expect(paid.paidAt).toBe("2026-06-05");

    const reverted = await revertChargeToPending(paid.id);
    expect(reverted.status).toBe("pendente");
    expect(reverted.paidAt).toBeNull();

    // Cancelamento de Pacote cancelando a Cobrança
    const pkgCancel = await createPackage({
      patientId: patient.id,
      totalConsultations: 5,
      totalPriceCents: 50000,
      referenceDate: "2026-06-02",
    });
    const cancelledWithCharge = await cancelPackage(pkgCancel.id, {
      chargeAction: "cancel",
    });
    expect(cancelledWithCharge.status).toBe("cancelado");
    expect(cancelledWithCharge.charge?.status).toBe("cancelada");
  });

  it("calcula indicadores mensais (Recebido por data de pagamento, Previsto no mês, Total em aberto geral) e filtra Cobranças por mês/ano, status e Paciente", async () => {
    const ana = await createPatient({ name: "Ana Silva" });
    const bruno = await createPatient({ name: "Bruno Costa" });

    // 1. Cobrança de Maio (pendente) -> entra no Total em aberto geral, mas não em Previsto de Junho
    const mayPending = await createPackage({
      patientId: ana.id,
      totalConsultations: 4,
      totalPriceCents: 40000,
      referenceDate: "2026-05-15",
    });

    // 2. Cobrança de Maio paga em Junho -> entra em Recebido de Junho (pela data de pagamento!)
    const mayPaidInJune = await createPackage({
      patientId: ana.id,
      totalConsultations: 2,
      totalPriceCents: 25000,
      referenceDate: "2026-05-28",
    });
    await markChargePaid(mayPaidInJune.charge!.id, { paidAt: "2026-06-03" });

    // 3. Cobrança de Junho paga em Junho (Bruno) -> entra em Recebido de Junho e na lista de Junho
    const junePaidInJune = await createConsultation({
      patientId: bruno.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-06-10",
      startTime: "10:00",
      priceCents: 15000,
    });
    const brunoOverview = await getPatientFinancialOverview(bruno.id);
    const junePaidCharge = brunoOverview.charges.find(
      (c) => c.consultationId === junePaidInJune.id,
    )!;
    await markChargePaid(junePaidCharge.id, { paidAt: "2026-06-10" });

    // 4. Cobrança de Junho paga em Julho -> NÃO entra em Recebido de Junho (paidAt é Julho)
    const junePaidInJuly = await createPackage({
      patientId: bruno.id,
      totalConsultations: 3,
      totalPriceCents: 30000,
      referenceDate: "2026-06-29",
    });
    await markChargePaid(junePaidInJuly.charge!.id, { paidAt: "2026-07-02" });

    // 5. Cobrança de Junho pendente (Ana) -> entra em Previsto de Junho e Total em aberto geral
    await createConsultation({
      patientId: ana.id,
      type: "avaliacao",
      modality: "domicilio",
      scheduledDate: "2026-06-18",
      startTime: "14:00",
      priceCents: 22000,
    });

    // 6. Cobrança de Junho cancelada (Bruno) -> não entra em Recebido, Previsto nem Total em aberto
    const juneCancelled = await createPackage({
      patientId: bruno.id,
      totalConsultations: 5,
      totalPriceCents: 50000,
      referenceDate: "2026-06-20",
    });
    await cancelPackage(juneCancelled.id, { chargeAction: "cancel" });

    // 7. Cobrança de Julho pendente -> entra no Total em aberto geral, mas não em Previsto de Junho
    await createPackage({
      patientId: bruno.id,
      totalConsultations: 2,
      totalPriceCents: 18000,
      referenceDate: "2026-07-05",
    });

    // Consulta do painel de Junho/2026 sem filtros adicionais
    const juneAll = await getMonthlyFinancialPanel({ year: 2026, month: 6 });

    // Recebido em Junho (paidAt em 2026-06): 25000 + 15000 = 40000
    expect(juneAll.receivedInMonthCents).toBe(40000);
    expect(juneAll.receivedInMonthCount).toBe(2);

    // Previsto em Junho (pendente com referenceDate em 2026-06): 22000
    expect(juneAll.expectedInMonthCents).toBe(22000);
    expect(juneAll.expectedInMonthCount).toBe(1);

    // Total em aberto geral (pendente de todos os meses): 40000 (Maio) + 22000 (Junho) + 18000 (Julho) = 80000
    expect(juneAll.totalOpenAllTimeCents).toBe(80000);
    expect(juneAll.totalOpenAllTimeCount).toBe(3);

    // Lista de Junho (referenceDate em 2026-06): 4 cobranças (#3, #4, #5, #6)
    expect(juneAll.charges).toHaveLength(4);
    expect(mayPending.charge?.id).toBeDefined();

    // Filtro por status = pendente em Junho
    const junePending = await getMonthlyFinancialPanel({
      year: 2026,
      month: 6,
      status: "pendente",
    });
    expect(junePending.charges).toHaveLength(1);
    expect(junePending.charges[0]?.patientName).toBe("Ana Silva");
    expect(junePending.charges[0]?.amountCents).toBe(22000);
    // Indicadores mensais permanecem consistentes com o mês
    expect(junePending.receivedInMonthCents).toBe(40000);
    expect(junePending.totalOpenAllTimeCents).toBe(80000);

    // Filtro por status = cancelada + patientId = Bruno
    const juneCancelledBruno = await getMonthlyFinancialPanel({
      year: 2026,
      month: 6,
      status: "cancelada",
      patientId: bruno.id,
    });
    expect(juneCancelledBruno.charges).toHaveLength(1);
    expect(juneCancelledBruno.charges[0]?.status).toBe("cancelada");
    expect(juneCancelledBruno.charges[0]?.patientId).toBe(bruno.id);

    // Filtro por status = paga + patientId = Ana em Junho (referência de Junho -> 0, pois a de Ana paga em Junho tinha referência em Maio)
    const junePaidAna = await getMonthlyFinancialPanel({
      year: 2026,
      month: 6,
      status: "paga",
      patientId: ana.id,
    });
    expect(junePaidAna.charges).toHaveLength(0);
  });

  it("gera CSV PT-BR com BOM, delimitador ';', valores BRL e datas DD/MM/AAAA respeitando escopos (month, year, all) e filtros ativos", async () => {
    const ana = await createPatient({ name: "Ana; \"Paula\" Silva" });
    const bruno = await createPatient({ name: "Bruno Lima" });

    // 2025 (ano anterior) - paga
    const pkg2025 = await createPackage({
      patientId: ana.id,
      totalConsultations: 10,
      totalPriceCents: 150000,
      referenceDate: "2025-11-10",
    });
    await markChargePaid(pkg2025.charge!.id, { paidAt: "2025-11-12" });

    // 2026-05 (outro mês do mesmo ano) - pendente
    await createConsultation({
      patientId: bruno.id,
      type: "avaliacao",
      modality: "domicilio",
      scheduledDate: "2026-05-20",
      startTime: "10:00",
      priceCents: 15000,
    });

    // 2026-06 (mês selecionado) - paga e pendente
    const pkgJune = await createPackage({
      patientId: ana.id,
      totalConsultations: 5,
      totalPriceCents: 60050,
      referenceDate: "2026-06-05",
    });
    await markChargePaid(pkgJune.charge!.id, { paidAt: "2026-06-06" });

    await createConsultation({
      patientId: bruno.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-06-15",
      startTime: "09:00",
      priceCents: 15000,
    });

    // Escopo Mês selecionado (2026-06) sem filtro de status/Paciente
    const monthExport = await exportChargesCsv({
      scope: "month",
      year: 2026,
      month: 6,
    });
    expect(monthExport.filename).toBe("cobrancas-2026-06.csv");
    expect(monthExport.rowCount).toBe(2);
    expect(monthExport.csv.startsWith("\uFEFF")).toBe(true);

    const monthLines = monthExport.csv.slice(1).split("\r\n");
    expect(monthLines[0]).toBe(
      "Data de referência;Paciente;Origem;Descrição;Valor (BRL);Status;Data de pagamento",
    );
    expect(monthLines[1]).toBe(
      '05/06/2026;"Ana; ""Paula"" Silva";Pacote;Pacote de 5 Consultas;600,50;Paga;06/06/2026',
    );
    expect(monthLines[2]).toBe(
      "15/06/2026;Bruno Lima;Consulta avulsa;Consulta (Acompanhamento • Consultório);150,00;Pendente;",
    );

    // Escopo Ano selecionado (2026) filtrado por Paciente = Bruno
    const yearBrunoExport = await exportChargesCsv({
      scope: "year",
      year: 2026,
      patientId: bruno.id,
    });
    expect(yearBrunoExport.filename).toBe("cobrancas-2026.csv");
    expect(yearBrunoExport.rowCount).toBe(2);

    // Escopo Todo o período filtrado por status = paga
    const allPaidExport = await exportChargesCsv({
      scope: "all",
      status: "paga",
    });
    expect(allPaidExport.filename).toBe("cobrancas-completo.csv");
    expect(allPaidExport.rowCount).toBe(2);
    const allPaidLines = allPaidExport.csv.slice(1).split("\r\n");
    expect(allPaidLines[1]).toContain("10/11/2025");
    expect(allPaidLines[1]).toContain("1500,00");
    expect(allPaidLines[1]).toContain("12/11/2025");
  });
});
