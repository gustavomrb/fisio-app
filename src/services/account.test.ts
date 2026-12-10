import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, resetTestDatabase } from "@/test/db";
import { auth } from "@/lib/auth";
import {
  changeAccountEmail,
  provisionAccount,
  resetAccountPassword,
} from "@/services/account";
import { runAccountCli } from "@/cli/account-runner";

async function signInAndGetCookie(email: string, password: string) {
  const res = await auth.api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  expect(res.ok).toBe(true);
  const raw = res.headers.get("set-cookie");
  if (!raw) throw new Error("Missing set-cookie header");
  return raw.split(";")[0];
}

describe("CLI administrativo de conta (provision, reset-password, change-email)", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("provisiona a conta única inicial e impede provisionar uma segunda conta", async () => {
    const created = await provisionAccount({
      email: "  Fisio@Exemplo.COM ",
      password: "SenhaInicial123!",
      name: "Dr. Lucas",
    });

    expect(created.email).toBe("fisio@exemplo.com");

    const cookie = await signInAndGetCookie(
      "fisio@exemplo.com",
      "SenhaInicial123!",
    );
    const session = await auth.api.getSession({
      headers: new Headers({ cookie }),
    });
    expect(session?.user.name).toBe("Dr. Lucas");

    await expect(
      provisionAccount({
        email: "outra@exemplo.com",
        password: "OutraSenha123!",
      }),
    ).rejects.toThrow(/já existe/i);
  });

  it("redefine a senha esquecida e revoga todas as sessões ativas em todos os dispositivos", async () => {
    await provisionAccount({
      email: "fisio@exemplo.com",
      password: "SenhaInicial123!",
    });

    const cookie1 = await signInAndGetCookie(
      "fisio@exemplo.com",
      "SenhaInicial123!",
    );
    const cookie2 = await signInAndGetCookie(
      "fisio@exemplo.com",
      "SenhaInicial123!",
    );

    const result = await resetAccountPassword({
      newPassword: "NovaSenhaRecuperada456!",
    });

    expect(result.email).toBe("fisio@exemplo.com");
    expect(result.revokedSessions).toBe(2);

    expect(
      await auth.api.getSession({ headers: new Headers({ cookie: cookie1 }) }),
    ).toBeNull();
    expect(
      await auth.api.getSession({ headers: new Headers({ cookie: cookie2 }) }),
    ).toBeNull();

    const oldRes = await auth.api.signInEmail({
      body: { email: "fisio@exemplo.com", password: "SenhaInicial123!" },
      asResponse: true,
    });
    expect(oldRes.ok).toBe(false);

    const newRes = await auth.api.signInEmail({
      body: { email: "fisio@exemplo.com", password: "NovaSenhaRecuperada456!" },
      asResponse: true,
    });
    expect(newRes.ok).toBe(true);
  });

  it("altera o e-mail de login e revoga todas as sessões ativas", async () => {
    await provisionAccount({
      email: "antigo@exemplo.com",
      password: "SenhaInicial123!",
    });

    const cookie = await signInAndGetCookie(
      "antigo@exemplo.com",
      "SenhaInicial123!",
    );

    const result = await changeAccountEmail({
      newEmail: "Novo@Exemplo.com",
    });

    expect(result).toEqual({
      previousEmail: "antigo@exemplo.com",
      email: "novo@exemplo.com",
      revokedSessions: 1,
    });

    expect(
      await auth.api.getSession({ headers: new Headers({ cookie }) }),
    ).toBeNull();

    const oldEmailRes = await auth.api.signInEmail({
      body: { email: "antigo@exemplo.com", password: "SenhaInicial123!" },
      asResponse: true,
    });
    expect(oldEmailRes.ok).toBe(false);

    const newEmailRes = await auth.api.signInEmail({
      body: { email: "novo@exemplo.com", password: "SenhaInicial123!" },
      asResponse: true,
    });
    expect(newEmailRes.ok).toBe(true);
  });

  it("executa os subcomandos provision, reset-password e change-email pela interface do CLI", async () => {
    const out1 = await runAccountCli([
      "provision",
      "--email",
      "cli@exemplo.com",
      "--password",
      "SenhaCli123!",
      "--name",
      "Dra. Clara",
    ]);
    expect(out1).toContain("cli@exemplo.com");

    const out2 = await runAccountCli([
      "change-email",
      "--email",
      "clara@exemplo.com",
    ]);
    expect(out2).toContain("clara@exemplo.com");

    const out3 = await runAccountCli([
      "reset-password",
      "--password",
      "NovaSenhaCli456!",
    ]);
    expect(out3).toContain("clara@exemplo.com");

    const loginRes = await auth.api.signInEmail({
      body: { email: "clara@exemplo.com", password: "NovaSenhaCli456!" },
      asResponse: true,
    });
    expect(loginRes.ok).toBe(true);
  });
});
