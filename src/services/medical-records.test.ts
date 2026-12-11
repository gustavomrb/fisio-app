import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  createConsultation,
  updateConsultationStatus,
} from "@/services/consultations";
import {
  createAssessment,
  createEvolution,
  deleteAssessment,
  deleteEvolution,
  getPatientMedicalRecord,
  listClinicalSummariesByPatientIds,
  updateAssessment,
  updateEvolution,
} from "@/services/medical-records";
import { createPatient } from "@/services/patients";
import { closeDb, resetTestDatabase } from "@/test/db";

describe("Serviço de Prontuário Clínico (Avaliações, Evoluções, Pendências e Resumo)", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("cria, edita e exclui Avaliações (avulsa e vinculada a Consulta de avaliação realizada) sem sobrescrever anteriores", async () => {
    const patient = await createPatient({ name: "Marina Costa" });

    const evalConsultation = await createConsultation({
      patientId: patient.id,
      type: "avaliacao",
      modality: "consultorio",
      scheduledDate: "2026-05-04",
      startTime: "09:00",
    });

    // Não permite vincular Avaliação enquanto Consulta não está realizada
    await expect(
      createAssessment({
        patientId: patient.id,
        consultationId: evalConsultation.id,
        assessmentDate: "2026-05-04",
        content: "Avaliação inicial em consulta agendada",
      }),
    ).rejects.toThrow(/realizada/i);

    await updateConsultationStatus(evalConsultation.id, {
      status: "realizada",
    });

    const linkedAssessment = await createAssessment({
      patientId: patient.id,
      consultationId: evalConsultation.id,
      assessmentDate: "2026-05-04",
      content: "Queixa principal: dor lombar há 3 semanas.",
    });

    expect(linkedAssessment.consultationId).toBe(evalConsultation.id);
    expect(linkedAssessment.assessmentDate).toBe("2026-05-04");
    expect(linkedAssessment.consultation?.startTime).toBe("09:00");

    // Não permite duplicar Avaliação vinculada à mesma Consulta
    await expect(
      createAssessment({
        patientId: patient.id,
        consultationId: evalConsultation.id,
        assessmentDate: "2026-05-04",
        content: "Tentativa duplicada",
      }),
    ).rejects.toThrow(/já possui/i);

    // Reavaliação avulsa com data editável coexiste sem sobrescrever a anterior
    const standaloneReassessment = await createAssessment({
      patientId: patient.id,
      assessmentDate: "2026-05-18",
      content: "Reavaliação: melhora de 60% na amplitude lombar.",
    });

    expect(standaloneReassessment.consultationId).toBeNull();

    // Edição de conteúdo e data
    const updated = await updateAssessment(standaloneReassessment.id, {
      assessmentDate: "2026-05-19",
      content: "Reavaliação atualizada: melhora de 70% na amplitude lombar.",
    });
    expect(updated.assessmentDate).toBe("2026-05-19");
    expect(updated.content).toContain("70%");

    // Não permite vincular Avaliação a Consulta de acompanhamento
    const followUp = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-05-11",
      startTime: "10:00",
    });
    await updateConsultationStatus(followUp.id, { status: "realizada" });

    await expect(
      createAssessment({
        patientId: patient.id,
        consultationId: followUp.id,
        assessmentDate: "2026-05-11",
        content: "Inválida em acompanhamento",
      }),
    ).rejects.toThrow(/avaliação/i);

    const recordBeforeDelete = await getPatientMedicalRecord(patient.id, {
      filter: "assessments",
    });
    expect(recordBeforeDelete.entries).toHaveLength(2);
    expect(recordBeforeDelete.latestAssessment?.id).toBe(
      standaloneReassessment.id,
    );

    // Exclusão da reavaliação mantém a anterior intacta
    await deleteAssessment(standaloneReassessment.id);
    const recordAfterDelete = await getPatientMedicalRecord(patient.id, {
      filter: "assessments",
    });
    expect(recordAfterDelete.entries).toHaveLength(1);
    expect(recordAfterDelete.latestAssessment?.id).toBe(linkedAssessment.id);
  });

  it("cria, edita e exclui Evolução (0 ou 1 por Consulta realizada, opcional em avaliação)", async () => {
    const patient = await createPatient({ name: "Carlos Eduardo" });

    const followUp = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "domicilio",
      scheduledDate: "2026-05-06",
      startTime: "14:00",
    });

    // Rejeita evolução em Consulta ainda agendada
    await expect(
      createEvolution({
        consultationId: followUp.id,
        content: "Evolução antes de realizar",
      }),
    ).rejects.toThrow(/realizada/i);

    await updateConsultationStatus(followUp.id, { status: "realizada" });

    const evolution = await createEvolution({
      consultationId: followUp.id,
      content: "Treino de marcha e fortalecimento de quadríceps.",
    });

    expect(evolution.patientId).toBe(patient.id);
    expect(evolution.consultation.scheduledDate).toBe("2026-05-06");
    expect(evolution.consultation.startTime).toBe("14:00");

    // Rejeita segunda Evolução na mesma Consulta
    await expect(
      createEvolution({
        consultationId: followUp.id,
        content: "Segunda evolução duplicada",
      }),
    ).rejects.toThrow(/já possui/i);

    // Edição
    const edited = await updateEvolution(evolution.id, {
      content: "Treino de marcha, fortalecimento e mobilidade de tornozelo.",
    });
    expect(edited.content).toContain("tornozelo");

    // Evolução opcional em Consulta de avaliação realizada é permitida
    const evalConsultation = await createConsultation({
      patientId: patient.id,
      type: "avaliacao",
      modality: "consultorio",
      scheduledDate: "2026-05-08",
      startTime: "08:30",
    });
    await updateConsultationStatus(evalConsultation.id, {
      status: "realizada",
    });

    const evalEvolution = await createEvolution({
      consultationId: evalConsultation.id,
      content: "Liberação miofascial inicial realizada na mesma consulta.",
    });
    expect(evalEvolution.consultation.type).toBe("avaliacao");

    // Como a Consulta de avaliação ainda não tem Avaliação vinculada, segue pendente
    const record = await getPatientMedicalRecord(patient.id);
    expect(record.pendingCount).toBe(1);
    expect(record.pendingConsultations[0]?.id).toBe(evalConsultation.id);
    expect(record.pendingConsultations[0]?.requiredRecordType).toBe(
      "avaliacao",
    );

    // Excluir Evolução do acompanhamento faz a Consulta voltar a ficar pendente
    await deleteEvolution(evolution.id);
    const recordAfterDelete = await getPatientMedicalRecord(patient.id);
    expect(recordAfterDelete.pendingCount).toBe(2);
  });

  it("ordena corretamente (reversa na tela, crescente na impressão), filtra por tipo, busca por palavra-chave e calcula pendências sem misturar cancelada/falta", async () => {
    const patient = await createPatient({ name: "Fernanda Lima" });

    const cEval = await createConsultation({
      patientId: patient.id,
      type: "avaliacao",
      modality: "consultorio",
      scheduledDate: "2026-05-01",
      startTime: "09:00",
    });
    await updateConsultationStatus(cEval.id, { status: "realizada" });

    const cFollow1 = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-05-05",
      startTime: "10:00",
    });
    await updateConsultationStatus(cFollow1.id, { status: "realizada" });

    const cPending = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "domicilio",
      scheduledDate: "2026-05-08",
      startTime: "15:00",
    });
    await updateConsultationStatus(cPending.id, { status: "realizada" });

    // Cancelada e falta NÃO entram no Prontuário nem como pendência
    const cCancelled = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-05-06",
      startTime: "11:00",
    });
    await updateConsultationStatus(cCancelled.id, { status: "cancelada" });

    const cNoShow = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-05-07",
      startTime: "11:00",
    });
    await updateConsultationStatus(cNoShow.id, { status: "falta" });

    const assessment = await createAssessment({
      patientId: patient.id,
      consultationId: cEval.id,
      assessmentDate: "2026-05-01",
      content: "Avaliação de ombro direito: tendinopatia do supraespinal.",
    });

    const evolution = await createEvolution({
      consultationId: cFollow1.id,
      content: "Exercícios pendulares e fortalecimento de manguito rotador.",
    });

    // Padrão: ordem cronológica reversa (pendente 08/05 -> evolução 05/05 -> avaliação 01/05)
    const descRecord = await getPatientMedicalRecord(patient.id);
    expect(descRecord.pendingCount).toBe(1);
    expect(descRecord.entries.map((e) => e.kind)).toEqual([
      "pending_consultation",
      "evolution",
      "assessment",
    ]);
    expect(descRecord.entries[0]?.sortDate).toBe("2026-05-08");
    expect(descRecord.entries[1]?.sortDate).toBe("2026-05-05");
    expect(descRecord.entries[2]?.sortDate).toBe("2026-05-01");

    // Ordem crescente (para impressão)
    const ascRecord = await getPatientMedicalRecord(patient.id, {
      order: "asc",
    });
    expect(ascRecord.entries.map((e) => e.kind)).toEqual([
      "assessment",
      "evolution",
      "pending_consultation",
    ]);

    // Filtro por Avaliações
    const onlyAssessments = await getPatientMedicalRecord(patient.id, {
      filter: "assessments",
    });
    expect(onlyAssessments.entries).toHaveLength(1);
    expect(
      onlyAssessments.entries[0]?.kind === "assessment" &&
        onlyAssessments.entries[0].assessment.id,
    ).toBe(assessment.id);

    // Filtro por Evoluções
    const onlyEvolutions = await getPatientMedicalRecord(patient.id, {
      filter: "evolutions",
    });
    expect(onlyEvolutions.entries).toHaveLength(1);
    expect(
      onlyEvolutions.entries[0]?.kind === "evolution" &&
        onlyEvolutions.entries[0].evolution.id,
    ).toBe(evolution.id);

    // Busca case-insensitive e sem acento por palavra-chave
    const searchResult = await getPatientMedicalRecord(patient.id, {
      search: "manguito",
    });
    expect(searchResult.entries).toHaveLength(1);
    expect(searchResult.entries[0]?.kind).toBe("evolution");

    const searchAccentInsensitive = await getPatientMedicalRecord(patient.id, {
      search: "avaliacao de ombro",
    });
    expect(searchAccentInsensitive.entries).toHaveLength(1);
    expect(searchAccentInsensitive.entries[0]?.kind).toBe("assessment");
  });

  it("preserva Avaliações e Evoluções quando o status da Consulta é revertido ou alterado", async () => {
    const patient = await createPatient({ name: "Roberto Alves" });

    const cEval = await createConsultation({
      patientId: patient.id,
      type: "avaliacao",
      modality: "consultorio",
      scheduledDate: "2026-05-10",
      startTime: "09:00",
    });
    await updateConsultationStatus(cEval.id, { status: "realizada" });
    const assessment = await createAssessment({
      patientId: patient.id,
      consultationId: cEval.id,
      assessmentDate: "2026-05-10",
      content: "Avaliação preservada após reversão.",
    });

    const cFollow = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-05-12",
      startTime: "10:00",
    });
    await updateConsultationStatus(cFollow.id, { status: "realizada" });
    const evolution = await createEvolution({
      consultationId: cFollow.id,
      content: "Evolução preservada após cancelamento/falta.",
    });

    // Reverte para agendada, cancelada e falta
    await updateConsultationStatus(cEval.id, { status: "agendada" });
    await updateConsultationStatus(cFollow.id, { status: "cancelada" });
    await updateConsultationStatus(cFollow.id, { status: "falta" });

    const record = await getPatientMedicalRecord(patient.id);
    expect(record.latestAssessment?.id).toBe(assessment.id);
    expect(record.latestEvolution?.id).toBe(evolution.id);
    expect(record.counts.assessments).toBe(1);
    expect(record.counts.evolutions).toBe(1);
    expect(record.pendingCount).toBe(0);
  });

  it("retorna resumo clínico imediato por paciente com última Avaliação e últimas 3 Evoluções", async () => {
    const patient = await createPatient({ name: "Patrícia Souza" });

    await createAssessment({
      patientId: patient.id,
      assessmentDate: "2026-04-01",
      content: "Avaliação antiga",
    });
    const latestAssessment = await createAssessment({
      patientId: patient.id,
      assessmentDate: "2026-05-01",
      content: "Avaliação mais recente",
    });

    const dates = ["2026-05-02", "2026-05-04", "2026-05-06", "2026-05-08"];
    for (let i = 0; i < dates.length; i++) {
      const c = await createConsultation({
        patientId: patient.id,
        type: "acompanhamento",
        modality: "consultorio",
        scheduledDate: dates[i],
        startTime: "09:00",
      });
      await updateConsultationStatus(c.id, { status: "realizada" });
      await createEvolution({
        consultationId: c.id,
        content: `Evolução #${i + 1}`,
      });
    }

    const summaries = await listClinicalSummariesByPatientIds([patient.id]);
    const summary = summaries[patient.id];
    expect(summary).toBeDefined();
    expect(summary?.latestAssessment?.id).toBe(latestAssessment.id);
    expect(summary?.recentEvolutions).toHaveLength(3);
    expect(summary?.recentEvolutions.map((e) => e.content)).toEqual([
      "Evolução #4",
      "Evolução #3",
      "Evolução #2",
    ]);
  });
});
