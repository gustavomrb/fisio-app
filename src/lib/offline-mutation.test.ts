import { describe, expect, it, vi } from "vitest";
import {
  isBrowserOffline,
  OFFLINE_MUTATION_ERROR_MESSAGE,
  runOnlineMutation,
} from "@/lib/offline-mutation";

describe("Guarda de mutações offline (sem fila offline)", () => {
  it("detecta quando o navegador está offline", () => {
    expect(isBrowserOffline({ onLine: false })).toBe(true);
    expect(isBrowserOffline({ onLine: true })).toBe(false);
    expect(isBrowserOffline({})).toBe(false);
  });

  it("rejeita imediatamente a mutação quando offline sem invocar a Server Action", async () => {
    const action = vi.fn().mockResolvedValue({ status: "success" });

    const result = await runOnlineMutation(action, {
      navigatorLike: { onLine: false },
    });

    expect(action).not.toHaveBeenCalled();
    expect(result).toEqual({
      status: "error",
      message: OFFLINE_MUTATION_ERROR_MESSAGE,
    });
  });

  it("retorna mensagem clara de sem conexão quando a rede cai durante a requisição", async () => {
    const action = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));

    const result = await runOnlineMutation(action, {
      navigatorLike: { onLine: true },
    });

    expect(action).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      status: "error",
      message: OFFLINE_MUTATION_ERROR_MESSAGE,
    });
  });

  it("repassa normalmente o resultado da Server Action quando online", async () => {
    const action = vi
      .fn()
      .mockResolvedValue({ status: "success", message: "Salvo." });

    const result = await runOnlineMutation(action, {
      navigatorLike: { onLine: true },
    });

    expect(result).toEqual({ status: "success", message: "Salvo." });
  });

  it("repropaga erros internos de redirecionamento do Next.js (NEXT_REDIRECT)", async () => {
    const redirectError = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/agenda;307;",
    });
    const action = vi.fn().mockRejectedValue(redirectError);

    await expect(
      runOnlineMutation(action, { navigatorLike: { onLine: true } }),
    ).rejects.toBe(redirectError);
  });
});
