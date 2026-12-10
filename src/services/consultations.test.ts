import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, resetTestDatabase } from "@/test/db";
import { createPatient } from "@/services/patients";
import { updateClinicSettings } from "@/services/settings";
import {
  ConsultationConflictError,
  createConsultation,
  getConsultationById,
  listConsultationsByDateRange,
  listConsultationsByPatient,
  rescheduleConsultation,
  updateConsultation,
  updateConsultationStatus,
} from "@/services/consultations";

describe("Serviço de Consultas (Agenda, Conflitos, Remarcação e Desfechos)", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("cria Consulta com duração padrão das Configurações, herda endereço do Consultório ou do Paciente e permite sobrescrita e marcar Consulta fora da faixa visual", async () => {
    await updateClinicSettings({
      clinicName: "Estúdio Fisio",
      clinicAddress: "Rua das Flores, 120 - Sala 4",
      professionalName: null,
      crefito: null,
      logoDataUrl: null,
      evaluationDurationMinutes: 75,
      followUpDurationMinutes: 45,
      evaluationClinicPriceCents: 20000,
      evaluationHomePriceCents: 25000,
      followUpClinicPriceCents: 15000,
      followUpHomePriceCents: 19000,
      scheduleStartHour: 8,
      scheduleEndHour: 18,
    });

    const patient = await createPatient({
      name: "Ana Clara Souza",
      address: "Av. Paulista, 900 - Apto 12",
    });

    // 1. Consulta em Consultório sem informar duração -> usa padrão de avaliação (75 min) e endereço do Consultório
    const clinicEval = await createConsultation({
      patientId: patient.id,
      type: "avaliacao",
      modality: "consultorio",
      scheduledDate: "2026-12-14",
      startTime: "06:30", // fora da faixa visual 08h-18h, deve ser permitido
    });

    expect(clinicEval.id).toBeTruthy();
    expect(clinicEval.status).toBe("agendada");
    expect(clinicEval.durationMinutes).toBe(75);
    expect(clinicEval.endTime).toBe("07:45");
    expect(clinicEval.addressOverride).toBeNull();
    expect(clinicEval.effectiveAddress).toBe("Rua das Flores, 120 - Sala 4");

    // 2. Consulta em domicílio sem sobrescrita -> usa padrão de acompanhamento (45 min) e endereço do Paciente
    const homeFollowUp = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "domicilio",
      scheduledDate: "2026-12-14",
      startTime: "10:00",
    });

    expect(homeFollowUp.durationMinutes).toBe(45);
    expect(homeFollowUp.endTime).toBe("10:45");
    expect(homeFollowUp.addressOverride).toBeNull();
    expect(homeFollowUp.effectiveAddress).toBe("Av. Paulista, 900 - Apto 12");

    // 3. Consulta em domicílio com sobrescrita de endereço e duração customizada fora da faixa visual
    const homeOverride = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "domicilio",
      scheduledDate: "2026-12-14",
      startTime: "21:30",
      durationMinutes: 60,
      addressOverride: "Rua Augusta, 500 - Casa 2",
    });

    expect(homeOverride.durationMinutes).toBe(60);
    expect(homeOverride.endTime).toBe("22:30");
    expect(homeOverride.addressOverride).toBe("Rua Augusta, 500 - Casa 2");
    expect(homeOverride.effectiveAddress).toBe("Rua Augusta, 500 - Casa 2");

    const fetched = await getConsultationById(homeOverride.id);
    expect(fetched).toEqual(homeOverride);
  });

  it("bloqueia conflito com Consulta agendada ou realizada listando as conflitantes, permite encaixe explícito e libera horário em cancelada/falta", async () => {
    const ana = await createPatient({ name: "Ana Silva" });
    const bruno = await createPatient({ name: "Bruno Costa" });
    const carla = await createPatient({ name: "Carla Dias" });

    // 09:00 - 10:00 (agendada)
    const first = await createConsultation({
      patientId: ana.id,
      type: "avaliacao",
      modality: "consultorio",
      scheduledDate: "2026-12-15",
      startTime: "09:00",
      durationMinutes: 60,
    });

    // Horário adjacente (10:00 - 10:50) não deve conflitar
    const adjacent = await createConsultation({
      patientId: bruno.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-12-15",
      startTime: "10:00",
      durationMinutes: 50,
    });
    expect(adjacent.startTime).toBe("10:00");

    // Sobreposição parcial (09:30 - 10:20) conflita com ambas (first e adjacent)
    let caughtError: unknown;
    try {
      await createConsultation({
        patientId: carla.id,
        type: "acompanhamento",
        modality: "domicilio",
        scheduledDate: "2026-12-15",
        startTime: "09:30",
        durationMinutes: 50,
      });
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(ConsultationConflictError);
    const conflictError = caughtError as ConsultationConflictError;
    expect(conflictError.conflicts.map((c) => c.id)).toEqual([
      first.id,
      adjacent.id,
    ]);
    expect(conflictError.conflicts[0]?.patientName).toBe("Ana Silva");

    // Confirmação explícita de encaixe (allowConflict: true) permite criar
    const encaixe = await createConsultation({
      patientId: carla.id,
      type: "acompanhamento",
      modality: "domicilio",
      scheduledDate: "2026-12-15",
      startTime: "09:30",
      durationMinutes: 50,
      allowConflict: true,
    });
    expect(encaixe.id).toBeTruthy();

    // Consulta marcada como realizada continua bloqueando sobreposição
    await updateConsultationStatus(first.id, { status: "realizada" });
    await expect(
      createConsultation({
        patientId: bruno.id,
        type: "acompanhamento",
        modality: "consultorio",
        scheduledDate: "2026-12-15",
        startTime: "09:00",
        durationMinutes: 30,
      }),
    ).rejects.toBeInstanceOf(ConsultationConflictError);

    // Consultas cancelada e falta liberam o horário e não geram conflito
    await updateConsultationStatus(first.id, {
      status: "cancelada",
      statusNote: "Paciente desmarcou por chuva",
    });
    await updateConsultationStatus(encaixe.id, {
      status: "falta",
      statusNote: "Não compareceu",
    });

    const reopenedSlot = await createConsultation({
      patientId: bruno.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-12-15",
      startTime: "09:00",
      durationMinutes: 60,
    });
    expect(reopenedSlot.status).toBe("agendada");
  });

  it("permite remarcação in-place (mesmo ID) e edição completa com checagem de conflito sem conflitar consigo mesma", async () => {
    const ana = await createPatient({
      name: "Ana Paula",
      address: "Rua A, 10",
    });
    const bruno = await createPatient({
      name: "Bruno Lima",
      address: "Rua B, 20",
    });

    const consulta = await createConsultation({
      patientId: ana.id,
      type: "avaliacao",
      modality: "consultorio",
      scheduledDate: "2026-12-16",
      startTime: "09:00",
      durationMinutes: 60,
    });

    const blocker = await createConsultation({
      patientId: bruno.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-12-16",
      startTime: "14:00",
      durationMinutes: 50,
    });

    // Remarcação sobrepondo o próprio horário (09:00 -> 09:30) não deve conflitar consigo mesma e preserva o mesmo ID
    const rescheduledSelf = await rescheduleConsultation(consulta.id, {
      scheduledDate: "2026-12-16",
      startTime: "09:30",
    });
    expect(rescheduledSelf.id).toBe(consulta.id);
    expect(rescheduledSelf.scheduledDate).toBe("2026-12-16");
    expect(rescheduledSelf.startTime).toBe("09:30");
    expect(rescheduledSelf.endTime).toBe("10:30");

    // Remarcação para horário ocupado por outro Paciente bloqueia por padrão
    await expect(
      rescheduleConsultation(consulta.id, {
        scheduledDate: "2026-12-16",
        startTime: "14:15",
      }),
    ).rejects.toBeInstanceOf(ConsultationConflictError);

    // Remarcação com encaixe explícito funciona e mantém o mesmo ID
    const rescheduledWithOverride = await rescheduleConsultation(consulta.id, {
      scheduledDate: "2026-12-16",
      startTime: "14:15",
      durationMinutes: 45,
      allowConflict: true,
    });
    expect(rescheduledWithOverride.id).toBe(consulta.id);
    expect(rescheduledWithOverride.startTime).toBe("14:15");
    expect(rescheduledWithOverride.durationMinutes).toBe(45);
    expect(blocker.id).not.toBe(rescheduledWithOverride.id);

    // Edição completa alterando modalidade, sobrescrita e duração
    const edited = await updateConsultation(consulta.id, {
      patientId: ana.id,
      type: "acompanhamento",
      modality: "domicilio",
      scheduledDate: "2026-12-17",
      startTime: "16:00",
      durationMinutes: 50,
      addressOverride: "Av. Brasil, 555",
    });
    expect(edited.id).toBe(consulta.id);
    expect(edited.type).toBe("acompanhamento");
    expect(edited.modality).toBe("domicilio");
    expect(edited.effectiveAddress).toBe("Av. Brasil, 555");
  });

  it("permite reverter status livremente em qualquer direção e registra observação curta opcional em cancelada/falta", async () => {
    const patient = await createPatient({ name: "Daniela Rocha" });
    const consulta = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-12-18",
      startTime: "11:00",
      durationMinutes: 50,
    });

    const realizada = await updateConsultationStatus(consulta.id, {
      status: "realizada",
    });
    expect(realizada.status).toBe("realizada");
    expect(realizada.statusNote).toBeNull();

    const falta = await updateConsultationStatus(consulta.id, {
      status: "falta",
      statusNote: "  Avisou em cima da hora  ",
    });
    expect(falta.status).toBe("falta");
    expect(falta.statusNote).toBe("Avisou em cima da hora");

    const cancelada = await updateConsultationStatus(consulta.id, {
      status: "cancelada",
      statusNote: "Remarcado a pedido",
    });
    expect(cancelada.status).toBe("cancelada");
    expect(cancelada.statusNote).toBe("Remarcado a pedido");

    const revertedToAgendada = await updateConsultationStatus(consulta.id, {
      status: "agendada",
    });
    expect(revertedToAgendada.status).toBe("agendada");
    expect(revertedToAgendada.statusNote).toBeNull();

    const backToRealizada = await updateConsultationStatus(consulta.id, {
      status: "realizada",
    });
    expect(backToRealizada.id).toBe(consulta.id);
    expect(backToRealizada.status).toBe("realizada");
  });

  it("lista Consultas por período com filtro de Modalidade e retorna histórico completo + Modalidade habitual do Paciente", async () => {
    const patient = await createPatient({
      name: "Eduardo Martins",
      address: "Rua das Acácias, 77",
    });

    const c1 = await createConsultation({
      patientId: patient.id,
      type: "avaliacao",
      modality: "domicilio",
      scheduledDate: "2026-12-10",
      startTime: "09:00",
      durationMinutes: 60,
    });
    const c2 = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-12-11",
      startTime: "15:00",
      durationMinutes: 50,
    });
    const c3 = await createConsultation({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "domicilio",
      scheduledDate: "2026-12-12",
      startTime: "08:00",
      durationMinutes: 50,
    });
    await updateConsultationStatus(c2.id, {
      status: "cancelada",
      statusNote: "Viagem",
    });

    const rangeAll = await listConsultationsByDateRange({
      startDate: "2026-12-10",
      endDate: "2026-12-12",
    });
    expect(rangeAll.map((c) => c.id)).toEqual([c1.id, c2.id, c3.id]);

    const rangeDomicilio = await listConsultationsByDateRange({
      startDate: "2026-12-10",
      endDate: "2026-12-12",
      modality: "domicilio",
    });
    expect(rangeDomicilio.map((c) => c.id)).toEqual([c1.id, c3.id]);

    const history = await listConsultationsByPatient(patient.id);
    expect(history.consultations.map((c) => c.id)).toEqual([
      c3.id,
      c2.id,
      c1.id,
    ]);
    expect(history.habitualModality).toBe("domicilio");
    expect(history.counts).toEqual({
      total: 3,
      agendada: 2,
      realizada: 0,
      falta: 0,
      cancelada: 1,
    });
  });
});
