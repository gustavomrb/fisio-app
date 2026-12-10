import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getDb, schema } from "@/db";
import { closeDb, resetTestDatabase } from "@/test/db";
import { extractSessionCookie } from "@/test/auth";
import { auth } from "@/lib/auth";
import { provisionAccount } from "@/services/account";

async function signInViaHttp(
  email: string,
  password: string,
  ip = "127.0.0.1",
) {
  const req = new Request("http://localhost:3000/api/auth/sign-in/email", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify({ email, password }),
  });

  return auth.handler(req);
}

describe("Fronteira Better Auth (acesso privado, sessões e rate limit)", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("bloqueia permanentemente o cadastro público via endpoint sign-up", async () => {
    const req = new Request("http://localhost:3000/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Invasor",
        email: "invasor@exemplo.com",
        password: "SenhaForte123!",
      }),
    });

    const res = await auth.handler(req);
    expect(res.ok).toBe(false);
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it("retorna resposta genérica idêntica para e-mail inexistente e senha incorreta", async () => {
    await provisionAccount({
      email: "fisio@exemplo.com",
      password: "SenhaForte123!",
    });

    const wrongPassword = await signInViaHttp(
      "fisio@exemplo.com",
      "SenhaErrada999!",
      "10.0.0.1",
    );
    const wrongEmail = await signInViaHttp(
      "naoexiste@exemplo.com",
      "SenhaErrada999!",
      "10.0.0.2",
    );

    expect(wrongPassword.status).toBe(401);
    expect(wrongEmail.status).toBe(401);

    const bodyWrongPassword = await wrongPassword.json();
    const bodyWrongEmail = await wrongEmail.json();
    expect(bodyWrongPassword.code).toBe(bodyWrongEmail.code);
    expect(bodyWrongPassword.message).toBe(bodyWrongEmail.message);
  });

  it("mantém sessões simultâneas de ~30 dias; Sair encerra só o dispositivo atual e Sair de todos encerra todos", async () => {
    await provisionAccount({
      email: "fisio@exemplo.com",
      password: "SenhaForte123!",
    });

    const device1Res = await signInViaHttp(
      "fisio@exemplo.com",
      "SenhaForte123!",
      "10.0.1.1",
    );
    const device2Res = await signInViaHttp(
      "fisio@exemplo.com",
      "SenhaForte123!",
      "10.0.1.2",
    );
    const device3Res = await signInViaHttp(
      "fisio@exemplo.com",
      "SenhaForte123!",
      "10.0.1.3",
    );

    expect(device1Res.ok).toBe(true);
    expect(device2Res.ok).toBe(true);
    expect(device3Res.ok).toBe(true);

    const cookie1 = extractSessionCookie(device1Res);
    const cookie2 = extractSessionCookie(device2Res);
    const cookie3 = extractSessionCookie(device3Res);

    const s1 = await auth.api.getSession({
      headers: new Headers({ cookie: cookie1 }),
    });
    expect(s1).not.toBeNull();
    const daysUntilExpiry =
      (new Date(s1!.session.expiresAt).getTime() - Date.now()) /
      (1000 * 60 * 60 * 24);
    expect(daysUntilExpiry).toBeGreaterThan(29);
    expect(daysUntilExpiry).toBeLessThanOrEqual(30.1);

    // "Sair" no dispositivo 1 encerra apenas a sessão 1
    await auth.api.signOut({ headers: new Headers({ cookie: cookie1 }) });

    expect(
      await auth.api.getSession({ headers: new Headers({ cookie: cookie1 }) }),
    ).toBeNull();
    expect(
      await auth.api.getSession({ headers: new Headers({ cookie: cookie2 }) }),
    ).not.toBeNull();
    expect(
      await auth.api.getSession({ headers: new Headers({ cookie: cookie3 }) }),
    ).not.toBeNull();

    // "Sair de todos os dispositivos" encerra 2 e 3
    await auth.api.revokeSessions({
      headers: new Headers({ cookie: cookie2 }),
    });

    expect(
      await auth.api.getSession({ headers: new Headers({ cookie: cookie2 }) }),
    ).toBeNull();
    expect(
      await auth.api.getSession({ headers: new Headers({ cookie: cookie3 }) }),
    ).toBeNull();
  });

  it("permite alterar senha informando a senha atual válida e rejeita senha atual incorreta", async () => {
    await provisionAccount({
      email: "fisio@exemplo.com",
      password: "SenhaForte123!",
    });

    const signInRes = await signInViaHttp(
      "fisio@exemplo.com",
      "SenhaForte123!",
      "10.0.2.1",
    );
    const cookie = extractSessionCookie(signInRes);
    const headers = new Headers({ cookie });

    await expect(
      auth.api.changePassword({
        headers,
        body: {
          currentPassword: "SenhaAtualErrada!",
          newPassword: "NovaSenhaForte456!",
          revokeOtherSessions: false,
        },
      }),
    ).rejects.toThrow();

    await auth.api.changePassword({
      headers,
      body: {
        currentPassword: "SenhaForte123!",
        newPassword: "NovaSenhaForte456!",
        revokeOtherSessions: false,
      },
    });

    const oldPassLogin = await signInViaHttp(
      "fisio@exemplo.com",
      "SenhaForte123!",
      "10.0.2.2",
    );
    expect(oldPassLogin.status).toBe(401);

    const newPassLogin = await signInViaHttp(
      "fisio@exemplo.com",
      "NovaSenhaForte456!",
      "10.0.2.3",
    );
    expect(newPassLogin.ok).toBe(true);
  });

  it("aplica rate limit após tentativas excessivas de login no mesmo IP", async () => {
    await provisionAccount({
      email: "fisio@exemplo.com",
      password: "SenhaForte123!",
    });

    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await signInViaHttp(
        "fisio@exemplo.com",
        "SenhaErrada999!",
        "10.0.9.99",
      );
      statuses.push(res.status);
    }

    expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
    expect(statuses[5]).toBe(429);
  });

  it("renova automaticamente a sessão deslizante e reemite Set-Cookie após updateAge", async () => {
    await provisionAccount({
      email: "fisio@exemplo.com",
      password: "SenhaForte123!",
    });

    const signInRes = await signInViaHttp(
      "fisio@exemplo.com",
      "SenhaForte123!",
      "10.0.5.1",
    );
    const cookie = extractSessionCookie(signInRes);

    const initial = await auth.api.getSession({
      headers: new Headers({ cookie }),
    });
    expect(initial).not.toBeNull();

    // Simulate a session that has been active for 5 days (past 1-day updateAge)
    const agedExpiresAt = new Date(Date.now() + 25 * 24 * 60 * 60 * 1000);
    const db = getDb();
    await db
      .update(schema.session)
      .set({ expiresAt: agedExpiresAt })
      .where(eq(schema.session.id, initial!.session.id));

    const refreshedResponse = await auth.api.getSession({
      headers: new Headers({ cookie }),
      asResponse: true,
    });

    expect(refreshedResponse.ok).toBe(true);
    expect(refreshedResponse.headers.get("set-cookie")).toBeTruthy();

    const refreshedData = (await refreshedResponse.json()) as {
      session: { expiresAt: string };
    };
    expect(new Date(refreshedData.session.expiresAt).getTime()).toBeGreaterThan(
      agedExpiresAt.getTime() + 4 * 24 * 60 * 60 * 1000,
    );
  });
});
