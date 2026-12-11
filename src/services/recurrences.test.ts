import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, resetTestDatabase } from "@/test/db";
import { createPatient } from "@/services/patients";
import {
  createConsultation,
  listConsultationsByDateRange,
  listConsultationsByPatient,
  updateConsultationStatus,
} from "@/services/consultations";
import {
  cancelConsultationSeries,
  createWeeklyRecurrence,
  previewWeeklyRecurrence,
  RecurrenceConflictError,
  rescheduleConsultationSeries,
  updateConsultationSeries,
} from "@/services/recurrences";

describe("Serviço de Recorrência Semanal de Consultas", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("materializa Recorrência semanal com múltiplos dias, horários e durações distintos encerrando por contagem e por data final", async () => {
    const patient = await createPatient({
      name: "Marina Oliveira",
      address: "Rua Harmonia, 310",
    });

    // 2026-12-14 é segunda-feira (weekday 0)
    // Regra: segunda 09:00 (50 min) e quarta 14:30 (60 min), encerrando após 5 Consultas
    // Esperado:
    // 1) 2026-12-14 (Seg) 09:00–09:50
    // 2) 2026-12-16 (Qua) 14:30–15:30
    // 3) 2026-12-21 (Seg) 09:00–09:50
    // 4) 2026-12-23 (Qua) 14:30–15:30
    // 5) 2026-12-28 (Seg) 09:00–09:50
    const byCount = await createWeeklyRecurrence({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "domicilio",
      addressOverride: "Rua dos Pinheiros, 45",
      startDate: "2026-12-14",
      endType: "count",
      occurrenceCount: 5,
      weekdayRules: [
        { weekday: 2, startTime: "14:30", durationMinutes: 60 },
        { weekday: 0, startTime: "09:00", durationMinutes: 50 },
      ],
    });

    expect(byCount.recurrence.id).toBeTruthy();
    expect(byCount.consultations).toHaveLength(5);
    expect(
      byCount.consultations.map((c) => ({
        date: c.scheduledDate,
        start: c.startTime,
        end: c.endTime,
        duration: c.durationMinutes,
        recurrenceId: c.recurrenceId,
        modality: c.modality,
        effectiveAddress: c.effectiveAddress,
        status: c.status,
      })),
    ).toEqual([
      {
        date: "2026-12-14",
        start: "09:00",
        end: "09:50",
        duration: 50,
        recurrenceId: byCount.recurrence.id,
        modality: "domicilio",
        effectiveAddress: "Rua dos Pinheiros, 45",
        status: "agendada",
      },
      {
        date: "2026-12-16",
        start: "14:30",
        end: "15:30",
        duration: 60,
        recurrenceId: byCount.recurrence.id,
        modality: "domicilio",
        effectiveAddress: "Rua dos Pinheiros, 45",
        status: "agendada",
      },
      {
        date: "2026-12-21",
        start: "09:00",
        end: "09:50",
        duration: 50,
        recurrenceId: byCount.recurrence.id,
        modality: "domicilio",
        effectiveAddress: "Rua dos Pinheiros, 45",
        status: "agendada",
      },
      {
        date: "2026-12-23",
        start: "14:30",
        end: "15:30",
        duration: 60,
        recurrenceId: byCount.recurrence.id,
        modality: "domicilio",
        effectiveAddress: "Rua dos Pinheiros, 45",
        status: "agendada",
      },
      {
        date: "2026-12-28",
        start: "09:00",
        end: "09:50",
        duration: 50,
        recurrenceId: byCount.recurrence.id,
        modality: "domicilio",
        effectiveAddress: "Rua dos Pinheiros, 45",
        status: "agendada",
      },
    ]);

    // Visíveis nas consultas por intervalo (Agenda) e na aba Consultas do Paciente
    const agendaRange = await listConsultationsByDateRange({
      startDate: "2026-12-14",
      endDate: "2026-12-31",
    });
    expect(agendaRange).toHaveLength(5);
    expect(
      agendaRange.every((c) => c.recurrenceId === byCount.recurrence.id),
    ).toBe(true);

    const patientHistory = await listConsultationsByPatient(patient.id);
    expect(patientHistory.counts.total).toBe(5);
    expect(patientHistory.counts.agendada).toBe(5);

    // Segunda Recorrência encerrando por data final (terça 11:00 45min e sexta 16:00 50min)
    // De 2027-01-04 (Seg) até 2027-01-15 (Sex):
    // 2027-01-05 (Ter), 2027-01-08 (Sex), 2027-01-12 (Ter), 2027-01-15 (Sex)
    const byUntil = await createWeeklyRecurrence({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      startDate: "2027-01-04",
      endType: "until",
      endDate: "2027-01-15",
      weekdayRules: [
        { weekday: 1, startTime: "11:00", durationMinutes: 45 },
        { weekday: 4, startTime: "16:00", durationMinutes: 50 },
      ],
    });

    expect(byUntil.consultations.map((c) => `${c.scheduledDate} ${c.startTime} (${c.durationMinutes}m)`)).toEqual([
      "2027-01-05 11:00 (45m)",
      "2027-01-08 16:00 (50m)",
      "2027-01-12 11:00 (45m)",
      "2027-01-15 16:00 (50m)",
    ]);
  });

  it("gera prévia destacando conflitos com Consultas agendadas/realizadas, ignora cancelada/falta, bloqueia criação sem encaixe e permite com allowConflict", async () => {
    const ana = await createPatient({ name: "Ana Pereira" });
    const bruno = await createPatient({ name: "Bruno Rocha" });

    // Conflito 1 (agendada): 2026-12-16 14:00–15:00 sobrepõe quarta 14:30–15:20
    const agendadaConflict = await createConsultation({
      patientId: bruno.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-12-16",
      startTime: "14:00",
      durationMinutes: 60,
    });

    // Conflito 2 (realizada): 2026-12-21 09:30–10:30 sobrepõe segunda 09:00–09:50
    const realizadaConflict = await createConsultation({
      patientId: bruno.id,
      type: "avaliacao",
      modality: "consultorio",
      scheduledDate: "2026-12-21",
      startTime: "09:30",
      durationMinutes: 60,
    });
    await updateConsultationStatus(realizadaConflict.id, {
      status: "realizada",
    });

    // Não deve conflitar (cancelada): 2026-12-14 09:00–09:50
    const cancelada = await createConsultation({
      patientId: bruno.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-12-14",
      startTime: "09:00",
      durationMinutes: 50,
    });
    await updateConsultationStatus(cancelada.id, { status: "cancelada" });

    // Não deve conflitar (falta): 2026-12-23 14:30–15:20
    const falta = await createConsultation({
      patientId: bruno.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-12-23",
      startTime: "14:30",
      durationMinutes: 50,
    });
    await updateConsultationStatus(falta.id, { status: "falta" });

    const recurrenceInput = {
      patientId: ana.id,
      type: "acompanhamento" as const,
      modality: "consultorio" as const,
      startDate: "2026-12-14",
      endType: "count" as const,
      occurrenceCount: 4,
      weekdayRules: [
        { weekday: 0, startTime: "09:00", durationMinutes: 50 },
        { weekday: 2, startTime: "14:30", durationMinutes: 50 },
      ],
    };

    const preview = await previewWeeklyRecurrence(recurrenceInput);

    expect(preview.totalOccurrences).toBe(4);
    expect(preview.conflictOccurrenceCount).toBe(2);
    expect(
      preview.occurrences.map((o) => ({
        date: o.scheduledDate,
        conflictIds: o.conflicts.map((c) => c.id),
      })),
    ).toEqual([
      { date: "2026-12-14", conflictIds: [] },
      { date: "2026-12-16", conflictIds: [agendadaConflict.id] },
      { date: "2026-12-21", conflictIds: [realizadaConflict.id] },
      { date: "2026-12-23", conflictIds: [] },
    ]);

    // Sem allowConflict deve rejeitar com RecurrenceConflictError e não gravar nenhuma Consulta da série
    let caughtError: unknown = null;
    try {
      await createWeeklyRecurrence(recurrenceInput);
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(RecurrenceConflictError);
    const conflictErr = caughtError as RecurrenceConflictError;
    expect(conflictErr.occurrenceConflicts).toHaveLength(2);
    expect(conflictErr.occurrenceConflicts.map((o) => o.scheduledDate)).toEqual([
      "2026-12-16",
      "2026-12-21",
    ]);

    const anaHistoryBefore = await listConsultationsByPatient(ana.id);
    expect(anaHistoryBefore.counts.total).toBe(0);

    // Com allowConflict: true deve materializar todas as 4 Consultas
    const created = await createWeeklyRecurrence({
      ...recurrenceInput,
      allowConflict: true,
    });
    expect(created.consultations).toHaveLength(4);
  });

  it("cancela Consultas da Recorrência respeitando escopo single e this_and_following (afetando apenas agendadas a partir da selecionada e preservando histórico)", async () => {
    const patient = await createPatient({ name: "Carlos Mendes" });

    // 5 segundas-feiras: 14/12, 21/12, 28/12, 04/01, 11/01
    const { consultations } = await createWeeklyRecurrence({
      patientId: patient.id,
      type: "acompanhamento",
      modality: "consultorio",
      startDate: "2026-12-14",
      endType: "count",
      occurrenceCount: 5,
      weekdayRules: [{ weekday: 0, startTime: "09:00", durationMinutes: 50 }],
    });

    const [c1, c2, c3, c4, c5] = consultations;

    // 1) Escopo "single" na c5 cancela apenas c5
    const singleCancel = await cancelConsultationSeries(c5.id, {
      scope: "single",
      statusNote: "Viagem pontual",
    });
    expect(singleCancel.affectedCount).toBe(1);
    expect(singleCancel.consultation.status).toBe("cancelada");
    expect(singleCancel.consultation.statusNote).toBe("Viagem pontual");

    // Reverte c5 para falta para testar preservação de histórico
    await updateConsultationStatus(c5.id, {
      status: "falta",
      statusNote: "Não compareceu",
    });
    // Marca c1 e c3 como realizadas
    await updateConsultationStatus(c1.id, { status: "realizada" });
    await updateConsultationStatus(c3.id, { status: "realizada" });

    // 2) Escopo "this_and_following" a partir de c2:
    // c1 (anterior, realizada) -> preservada
    // c2 (âncora, agendada) -> cancelada
    // c3 (futura, realizada) -> preservada!
    // c4 (futura, agendada) -> cancelada
    // c5 (futura, falta) -> preservada!
    const seriesCancel = await cancelConsultationSeries(c2.id, {
      scope: "this_and_following",
      statusNote: "Pausa no tratamento",
    });

    expect(seriesCancel.affectedCount).toBe(2);
    expect(
      seriesCancel.affectedConsultations.map((c) => c.id).sort(),
    ).toEqual([c2.id, c4.id].sort());

    const after = await listConsultationsByDateRange({
      startDate: "2026-12-14",
      endDate: "2027-01-15",
    });
    expect(
      after.map((c) => ({
        date: c.scheduledDate,
        status: c.status,
        note: c.statusNote,
      })),
    ).toEqual([
      { date: "2026-12-14", status: "realizada", note: null },
      { date: "2026-12-21", status: "cancelada", note: "Pausa no tratamento" },
      { date: "2026-12-28", status: "realizada", note: null },
      { date: "2027-01-04", status: "cancelada", note: "Pausa no tratamento" },
      { date: "2027-01-11", status: "falta", note: "Não compareceu" },
    ]);
  });

  it("edita e remarca Consultas da Recorrência nos escopos single e this_and_following preservando histórico e verificando conflitos no lote", async () => {
    const ana = await createPatient({
      name: "Ana Costa",
      address: "Rua das Palmeiras, 100",
    });
    const bruno = await createPatient({ name: "Bruno Lima" });

    // Série: Seg 09:00 (50m) e Qua 14:30 (60m), 4 Consultas:
    // c1: 2026-12-14 (Seg) 09:00 50m
    // c2: 2026-12-16 (Qua) 14:30 60m
    // c3: 2026-12-21 (Seg) 09:00 50m
    // c4: 2026-12-23 (Qua) 14:30 60m
    const { consultations } = await createWeeklyRecurrence({
      patientId: ana.id,
      type: "acompanhamento",
      modality: "consultorio",
      startDate: "2026-12-14",
      endType: "count",
      occurrenceCount: 4,
      weekdayRules: [
        { weekday: 0, startTime: "09:00", durationMinutes: 50 },
        { weekday: 2, startTime: "14:30", durationMinutes: 60 },
      ],
    });

    const [c1, c2, c3, c4] = consultations;
    // Marca c1 como realizada (histórico)
    await updateConsultationStatus(c1.id, { status: "realizada" });

    // 1) Edição "single" em c2 altera apenas c2
    const singleEdit = await updateConsultationSeries(c2.id, {
      scope: "single",
      patientId: ana.id,
      type: "avaliacao",
      modality: "consultorio",
      scheduledDate: c2.scheduledDate,
      startTime: "15:00",
      durationMinutes: 60,
    });
    expect(singleEdit.affectedCount).toBe(1);
    expect(singleEdit.consultation.type).toBe("avaliacao");
    expect(singleEdit.consultation.startTime).toBe("15:00");

    // 2) Edição "this_and_following" a partir de c2 mudando APENAS modalidade e endereço
    // Deve atualizar c2, c3 e c4 mantendo seus horários e durações distintos e preservando c1 (realizada)
    const modalityEdit = await updateConsultationSeries(c2.id, {
      scope: "this_and_following",
      patientId: ana.id,
      type: "avaliacao",
      modality: "domicilio",
      addressOverride: "Rua Nova, 55",
      scheduledDate: c2.scheduledDate,
      startTime: "15:00",
      durationMinutes: 60,
    });
    expect(modalityEdit.affectedCount).toBe(3);

    const afterModality = await listConsultationsByDateRange({
      startDate: "2026-12-14",
      endDate: "2026-12-31",
    });
    expect(
      afterModality.map((c) => ({
        id: c.id,
        modality: c.modality,
        start: c.startTime,
        duration: c.durationMinutes,
        address: c.effectiveAddress,
        status: c.status,
      })),
    ).toEqual([
      {
        id: c1.id,
        modality: "consultorio",
        start: "09:00",
        duration: 50,
        address: null,
        status: "realizada",
      },
      {
        id: c2.id,
        modality: "domicilio",
        start: "15:00",
        duration: 60,
        address: "Rua Nova, 55",
        status: "agendada",
      },
      {
        id: c3.id,
        modality: "domicilio",
        start: "09:00",
        duration: 50,
        address: "Rua Nova, 55",
        status: "agendada",
      },
      {
        id: c4.id,
        modality: "domicilio",
        start: "14:30",
        duration: 60,
        address: "Rua Nova, 55",
        status: "agendada",
      },
    ]);

    // 3) Conflito em lote ao remarcar "this_and_following":
    // Cria Consulta de Bruno em 2026-12-24 10:00–11:00
    await createConsultation({
      patientId: bruno.id,
      type: "acompanhamento",
      modality: "consultorio",
      scheduledDate: "2026-12-24",
      startTime: "10:00",
      durationMinutes: 60,
    });

    // Remarcar c3 (+1 dia: 2026-12-21 -> 2026-12-22, e c4: 2026-12-23 -> 2026-12-24) mudando horário para 10:00
    // Deve conflitar em 2026-12-24 com Bruno e não alterar nada sem allowConflict
    let caught: unknown = null;
    try {
      await rescheduleConsultationSeries(c3.id, {
        scope: "this_and_following",
        scheduledDate: "2026-12-22",
        startTime: "10:00",
        durationMinutes: 45,
      });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(RecurrenceConflictError);

    // Com allowConflict: true deve remarcar c3 e c4 mantendo c1 e c2 intactas
    const rescheduled = await rescheduleConsultationSeries(c3.id, {
      scope: "this_and_following",
      scheduledDate: "2026-12-22",
      startTime: "10:00",
      durationMinutes: 45,
      allowConflict: true,
    });
    expect(rescheduled.affectedCount).toBe(2);
    expect(
      rescheduled.affectedConsultations.map((c) => ({
        id: c.id,
        date: c.scheduledDate,
        start: c.startTime,
        duration: c.durationMinutes,
      })),
    ).toEqual([
      { id: c3.id, date: "2026-12-22", start: "10:00", duration: 45 },
      { id: c4.id, date: "2026-12-24", start: "10:00", duration: 45 },
    ]);
  });
});
