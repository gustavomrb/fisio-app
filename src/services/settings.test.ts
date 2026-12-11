import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, resetTestDatabase } from "@/test/db";
import {
  getClinicInitials,
  getClinicSettings,
  getDefaultDurationMinutes,
  getDefaultPriceCents,
  updateClinicSettings,
  updateThemePreference,
} from "@/services/settings";

describe("Serviço de Configurações do Consultório (singleton)", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("inicializa e persiste o registro singleton com valores padrão na primeira leitura", async () => {
    const first = await getClinicSettings();
    const second = await getClinicSettings();

    expect(first.id).toBe("default");
    expect(first.clinicName).toBe("Fisio App");
    expect(first.evaluationDurationMinutes).toBe(60);
    expect(first.followUpDurationMinutes).toBe(50);
    expect(first.evaluationClinicPriceCents).toBe(0);
    expect(first.evaluationHomePriceCents).toBe(0);
    expect(first.followUpClinicPriceCents).toBe(0);
    expect(first.followUpHomePriceCents).toBe(0);
    expect(first.defaultPackageConsultations).toBe(10);
    expect(first.defaultPackagePriceCents).toBe(0);
    expect(first.scheduleStartHour).toBe(7);
    expect(first.scheduleEndHour).toBe(21);
    expect(first.themePreference).toBe("system");
    expect(second.id).toBe(first.id);
  });

  it("atualiza identidade, logo, durações, valores 2x2, faixa horária e resolve defaults por tipo e Modalidade", async () => {
    const sampleLogo =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

    const updated = await updateClinicSettings({
      clinicName: "  Estúdio Movimento  ",
      clinicAddress: "  Rua das Palmeiras, 420 - Sala 3 ",
      professionalName: " Dra. Camila Rocha ",
      crefito: " CREFITO-3/123456-F ",
      logoDataUrl: sampleLogo,
      evaluationDurationMinutes: 75,
      followUpDurationMinutes: 45,
      evaluationClinicPriceCents: 22000,
      evaluationHomePriceCents: 28000,
      followUpClinicPriceCents: 15000,
      followUpHomePriceCents: 19000,
      defaultPackageConsultations: 8,
      defaultPackagePriceCents: 112000,
      scheduleStartHour: 8,
      scheduleEndHour: 20,
      themePreference: "dark",
    });

    expect(updated.clinicName).toBe("Estúdio Movimento");
    expect(updated.clinicAddress).toBe("Rua das Palmeiras, 420 - Sala 3");
    expect(updated.professionalName).toBe("Dra. Camila Rocha");
    expect(updated.crefito).toBe("CREFITO-3/123456-F");
    expect(updated.logoDataUrl).toBe(sampleLogo);
    expect(updated.scheduleStartHour).toBe(8);
    expect(updated.scheduleEndHour).toBe(20);
    expect(updated.themePreference).toBe("dark");

    const reloaded = await getClinicSettings();
    expect(reloaded.clinicName).toBe("Estúdio Movimento");
    expect(reloaded.defaultPackageConsultations).toBe(8);
    expect(reloaded.defaultPackagePriceCents).toBe(112000);
    expect(getDefaultDurationMinutes(reloaded, "avaliacao")).toBe(75);
    expect(getDefaultDurationMinutes(reloaded, "acompanhamento")).toBe(45);
    expect(getDefaultPriceCents(reloaded, "avaliacao", "consultorio")).toBe(
      22000,
    );
    expect(getDefaultPriceCents(reloaded, "avaliacao", "domicilio")).toBe(28000);
    expect(
      getDefaultPriceCents(reloaded, "acompanhamento", "consultorio"),
    ).toBe(15000);
    expect(getDefaultPriceCents(reloaded, "acompanhamento", "domicilio")).toBe(
      19000,
    );
  });

  it("rejeita faixa horária inválida, durações inválidas, valores negativos e logo malformado", async () => {
    await expect(
      updateClinicSettings({
        clinicName: "Estúdio Movimento",
        evaluationDurationMinutes: 60,
        followUpDurationMinutes: 50,
        evaluationClinicPriceCents: 0,
        evaluationHomePriceCents: 0,
        followUpClinicPriceCents: 0,
        followUpHomePriceCents: 0,
        scheduleStartHour: 20,
        scheduleEndHour: 20,
        themePreference: "system",
      }),
    ).rejects.toThrow(/horário final/i);

    await expect(
      updateClinicSettings({
        clinicName: "Estúdio Movimento",
        evaluationDurationMinutes: 0,
        followUpDurationMinutes: 50,
        evaluationClinicPriceCents: 0,
        evaluationHomePriceCents: 0,
        followUpClinicPriceCents: 0,
        followUpHomePriceCents: 0,
        scheduleStartHour: 7,
        scheduleEndHour: 21,
        themePreference: "system",
      }),
    ).rejects.toThrow();

    await expect(
      updateClinicSettings({
        clinicName: "Estúdio Movimento",
        evaluationDurationMinutes: 60,
        followUpDurationMinutes: 50,
        evaluationClinicPriceCents: -100,
        evaluationHomePriceCents: 0,
        followUpClinicPriceCents: 0,
        followUpHomePriceCents: 0,
        scheduleStartHour: 7,
        scheduleEndHour: 21,
        themePreference: "system",
      }),
    ).rejects.toThrow(/negativo/i);

    await expect(
      updateClinicSettings({
        clinicName: "Estúdio Movimento",
        evaluationDurationMinutes: 60,
        followUpDurationMinutes: 50,
        evaluationClinicPriceCents: 0,
        evaluationHomePriceCents: 0,
        followUpClinicPriceCents: 0,
        followUpHomePriceCents: 0,
        defaultPackageConsultations: 0,
        defaultPackagePriceCents: 0,
        scheduleStartHour: 7,
        scheduleEndHour: 21,
        themePreference: "system",
      }),
    ).rejects.toThrow(/Pacote padrão/i);

    await expect(
      updateClinicSettings({
        clinicName: "Estúdio Movimento",
        logoDataUrl: "javascript:alert(1)",
        evaluationDurationMinutes: 60,
        followUpDurationMinutes: 50,
        evaluationClinicPriceCents: 0,
        evaluationHomePriceCents: 0,
        followUpClinicPriceCents: 0,
        followUpHomePriceCents: 0,
        scheduleStartHour: 7,
        scheduleEndHour: 21,
        themePreference: "system",
      }),
    ).rejects.toThrow(/logo/i);
  });

  it("atualiza a preferência de tema de forma independente e calcula iniciais do Consultório", async () => {
    await getClinicSettings();
    const light = await updateThemePreference("light");
    expect(light.themePreference).toBe("light");

    const reloaded = await getClinicSettings();
    expect(reloaded.themePreference).toBe("light");

    expect(getClinicInitials("Estúdio Movimento")).toBe("EM");
    expect(getClinicInitials("Estúdio de Fisioterapia Sul")).toBe("ES");
    expect(getClinicInitials("Fisio")).toBe("FI");
    expect(getClinicInitials("   ")).toBe("FA");
  });
});
