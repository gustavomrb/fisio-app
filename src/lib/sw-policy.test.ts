import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  OFFLINE_FALLBACK_PATH,
  PRECACHE_URLS,
  shouldServeOfflineFallback,
} from "@/lib/sw-policy";

describe("Política do Service Worker mínimo (online-only)", () => {
  it("faz precache exclusivamente da página estática /offline", () => {
    expect(OFFLINE_FALLBACK_PATH).toBe("/offline");
    expect(PRECACHE_URLS).toEqual(["/offline"]);
  });

  it("permite fallback /offline apenas para navegações GET comuns", () => {
    expect(
      shouldServeOfflineFallback({
        method: "GET",
        mode: "navigate",
        pathname: "/agenda",
      }),
    ).toBe(true);

    expect(
      shouldServeOfflineFallback({
        method: "GET",
        mode: "navigate",
        pathname: "/pacientes/123",
      }),
    ).toBe(true);
  });

  it("nunca intercepta mutações POST, chamadas /api, /_next ou payloads RSC", () => {
    expect(
      shouldServeOfflineFallback({
        method: "POST",
        mode: "navigate",
        pathname: "/agenda",
      }),
    ).toBe(false);

    expect(
      shouldServeOfflineFallback({
        method: "GET",
        mode: "cors",
        pathname: "/agenda",
      }),
    ).toBe(false);

    expect(
      shouldServeOfflineFallback({
        method: "GET",
        mode: "navigate",
        pathname: "/api/financeiro/export",
      }),
    ).toBe(false);

    expect(
      shouldServeOfflineFallback({
        method: "GET",
        mode: "navigate",
        pathname: "/_next/static/chunk.js",
      }),
    ).toBe(false);

    expect(
      shouldServeOfflineFallback({
        method: "GET",
        mode: "navigate",
        pathname: "/agenda",
        hasRscHeader: true,
      }),
    ).toBe(false);

    expect(
      shouldServeOfflineFallback({
        method: "GET",
        mode: "navigate",
        pathname: "/agenda",
        search: "?_rsc=abc123",
      }),
    ).toBe(false);
  });

  it("mantém public/sw.js em modo network-only sem cache de respostas privadas ou RSC", () => {
    const swPath = path.resolve(process.cwd(), "public/sw.js");
    const source = fs.readFileSync(swPath, "utf8");

    expect(source).toContain('"/offline"');
    expect(source).toContain('request.mode !== "navigate"');
    expect(source).toContain('request.method !== "GET"');
    expect(source).toContain('request.headers.has("RSC")');
    expect(source).not.toContain("cache.put(");
  });
});
