import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET } from "@/app/api/financeiro/export/route";
import { auth } from "@/lib/auth";
import { provisionAccount } from "@/services/account";
import { createPackage, markChargePaid } from "@/services/financial";
import { createPatient } from "@/services/patients";
import { extractSessionCookie } from "@/test/auth";
import { closeDb, resetTestDatabase } from "@/test/db";

async function signInAndGetCookie(email: string, password: string) {
  const req = new Request("http://localhost:3000/api/auth/sign-in/email", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "127.0.0.10",
    },
    body: JSON.stringify({ email, password }),
  });
  const res = await auth.handler(req);
  expect(res.ok).toBe(true);
  const cookie = extractSessionCookie(res);
  expect(cookie).toBeTruthy();
  return cookie!;
}

describe("Route Handler GET /api/financeiro/export", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("retorna 401 sem sessão autenticada", async () => {
    const req = new Request(
      "http://localhost:3000/api/financeiro/export?scope=month&year=2026&month=6",
    );
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it("retorna CSV com BOM, headers de download e respeita filtros com sessão válida", async () => {
    await provisionAccount({
      email: "fisio@exemplo.com",
      password: "SenhaForte123!",
    });
    const cookie = await signInAndGetCookie(
      "fisio@exemplo.com",
      "SenhaForte123!",
    );

    const patient = await createPatient({ name: "Carla Mendes" });
    const pkg = await createPackage({
      patientId: patient.id,
      totalConsultations: 4,
      totalPriceCents: 48000,
      referenceDate: "2026-06-10",
    });
    await markChargePaid(pkg.charge!.id, { paidAt: "2026-06-11" });

    const req = new Request(
      `http://localhost:3000/api/financeiro/export?scope=month&year=2026&month=6&status=paga&patientId=${patient.id}`,
      {
        headers: {
          cookie,
        },
      },
    );
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe(
      'attachment; filename="cobrancas-2026-06.csv"',
    );
    expect(res.headers.get("cache-control")).toBe("no-store");

    const bytes = new Uint8Array(await res.arrayBuffer());
    // UTF-8 BOM: 0xEF 0xBB 0xBF
    expect(bytes[0]).toBe(0xef);
    expect(bytes[1]).toBe(0xbb);
    expect(bytes[2]).toBe(0xbf);

    const text = new TextDecoder("utf-8").decode(bytes);
    expect(text).toContain(
      "Data de referência;Paciente;Origem;Descrição;Valor (BRL);Status;Data de pagamento",
    );
    expect(text).toContain(
      "10/06/2026;Carla Mendes;Pacote;Pacote de 4 Consultas;480,00;Paga;11/06/2026",
    );
  });
});
