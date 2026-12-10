import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, resetTestDatabase } from "@/test/db";
import {
  buildLoginRedirectUrl,
  sanitizeCallbackUrl,
} from "@/lib/auth/callback-url";
import { resolveSessionGuard } from "@/lib/auth/guard";
import { auth } from "@/lib/auth";
import { provisionAccount } from "@/services/account";

describe("Guarda de sessão e callbackUrl", () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("preserva caminhos relativos válidos e bloqueia open redirects em callbackUrl", () => {
    expect(sanitizeCallbackUrl("/pacientes")).toBe("/pacientes");
    expect(sanitizeCallbackUrl("/agenda?view=week&date=2026-12-10")).toBe(
      "/agenda?view=week&date=2026-12-10",
    );
    expect(sanitizeCallbackUrl("https://evil.example/phish")).toBe("/agenda");
    expect(sanitizeCallbackUrl("//evil.example/phish")).toBe("/agenda");
    expect(sanitizeCallbackUrl("/login")).toBe("/agenda");
    expect(sanitizeCallbackUrl("/login?callbackUrl=/agenda")).toBe("/agenda");
    expect(sanitizeCallbackUrl(undefined)).toBe("/agenda");
  });

  it("monta URL de redirecionamento para /login preservando callbackUrl", () => {
    expect(buildLoginRedirectUrl("/pacientes", "?status=ativo")).toBe(
      "/login?callbackUrl=%2Fpacientes%3Fstatus%3Dativo",
    );
    expect(buildLoginRedirectUrl("/")).toBe("/login");
  });

  it("redireciona acesso anônimo para /login com callbackUrl", async () => {
    const result = await resolveSessionGuard({
      headers: new Headers(),
      callbackUrl: "/financeiro?mes=2026-12",
    });

    expect(result).toEqual({
      authorized: false,
      redirectTo: "/login?callbackUrl=%2Ffinanceiro%3Fmes%3D2026-12",
    });
  });

  it("autoriza requisição com cookie de sessão válido e rejeita após revogação", async () => {
    await provisionAccount({
      email: "fisio@exemplo.com",
      password: "SenhaForte123!",
      name: "Dra. Helena",
    });

    const signInResponse = await auth.api.signInEmail({
      body: {
        email: "fisio@exemplo.com",
        password: "SenhaForte123!",
      },
      asResponse: true,
    });

    expect(signInResponse.ok).toBe(true);
    const setCookie = signInResponse.headers.get("set-cookie");
    expect(setCookie).toBeTruthy();

    const cookieHeader = setCookie!.split(";")[0];
    const authHeaders = new Headers({ cookie: cookieHeader });

    const authorized = await resolveSessionGuard({
      headers: authHeaders,
      callbackUrl: "/pacientes",
    });

    expect(authorized.authorized).toBe(true);
    if (authorized.authorized) {
      expect(authorized.user.email).toBe("fisio@exemplo.com");
    }

    await auth.api.signOut({ headers: authHeaders });

    const afterSignOut = await resolveSessionGuard({
      headers: authHeaders,
      callbackUrl: "/pacientes",
    });

    expect(afterSignOut).toEqual({
      authorized: false,
      redirectTo: "/login?callbackUrl=%2Fpacientes",
    });
  });
});
