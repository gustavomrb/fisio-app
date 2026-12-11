import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import { proxy } from "@/proxy";

describe("Manifest PWA e fronteira pública do proxy", () => {
  it("expõe Web App Manifest válido no padrão Estúdio Contemporâneo", () => {
    const data = manifest();

    expect(data.name).toBe("Fisio App");
    expect(data.short_name).toBe("Fisio App");
    expect(data.display).toBe("standalone");
    expect(data.start_url).toBe("/agenda");
    expect(data.scope).toBe("/");
    expect(data.lang).toBe("pt-BR");
    expect(data.background_color).toBe("#fafafa");
    expect(data.theme_color).toBe("#141416");

    const icons = data.icons ?? [];
    expect(icons.some((icon) => icon.sizes === "192x192")).toBe(true);
    expect(icons.some((icon) => icon.sizes === "512x512")).toBe(true);
    expect(
      icons.some(
        (icon) => icon.sizes === "512x512" && icon.purpose === "maskable",
      ),
    ).toBe(true);
  });

  it("permite acesso público a /offline, /manifest.webmanifest e /sw.js sem redirecionar para /login", async () => {
    for (const path of ["/offline", "/manifest.webmanifest", "/sw.js"]) {
      const request = new NextRequest(`http://localhost:3000${path}`);
      const response = await proxy(request);

      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    }
  });
});
