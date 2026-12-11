import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

interface SwTestHarness {
  listeners: Record<string, ((event: unknown) => void)[]>;
  cacheStore: Map<string, Map<string, Response>>;
  fetchMock: ReturnType<typeof vi.fn>;
  skipWaiting: ReturnType<typeof vi.fn>;
  claim: ReturnType<typeof vi.fn>;
}

function loadServiceWorker(): SwTestHarness {
  const swPath = path.resolve(process.cwd(), "public/sw.js");
  const source = fs.readFileSync(swPath, "utf8");

  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  const cacheStore = new Map<string, Map<string, Response>>();
  const fetchMock = vi.fn();
  const skipWaiting = vi.fn().mockResolvedValue(undefined);
  const claim = vi.fn().mockResolvedValue(undefined);

  const caches = {
    async open(name: string) {
      let bucket = cacheStore.get(name);
      if (!bucket) {
        bucket = new Map();
        cacheStore.set(name, bucket);
      }
      return {
        async add(req: Request | string) {
          const url = typeof req === "string" ? req : new URL(req.url).pathname;
          bucket.set(url, new Response("<html>Offline</html>", { status: 200 }));
        },
        async match(url: string) {
          return bucket.get(url);
        },
      };
    },
    async keys() {
      return Array.from(cacheStore.keys());
    },
    async delete(name: string) {
      return cacheStore.delete(name);
    },
  };

  const selfObj = {
    location: { origin: "http://localhost:3000" },
    skipWaiting,
    clients: { claim },
    addEventListener(type: string, cb: (event: unknown) => void) {
      listeners[type] = listeners[type] ?? [];
      listeners[type].push(cb);
    },
  };

  vm.runInNewContext(source, {
    self: selfObj,
    caches,
    fetch: fetchMock,
    URL,
    Request: class MockRequest {
      url: string;
      cache?: string;
      constructor(input: string, init?: { cache?: string }) {
        this.url = input.startsWith("http")
          ? input
          : `http://localhost:3000${input}`;
        this.cache = init?.cache;
      }
    },
    Response,
  });

  return { listeners, cacheStore, fetchMock, skipWaiting, claim };
}

function createFetchEvent(options: {
  url: string;
  method?: string;
  mode?: string;
  headers?: Record<string, string>;
}) {
  let responsePromise: Promise<Response> | null = null;
  const headers = new Headers(options.headers);
  return {
    request: {
      url: options.url,
      method: options.method ?? "GET",
      mode: options.mode ?? "navigate",
      headers,
    },
    respondWith(promise: Promise<Response>) {
      responsePromise = promise;
    },
    getResponsePromise: () => responsePromise,
  };
}

describe("Service Worker mínimo real (public/sw.js, online-only)", () => {
  it("faz precache exclusivamente de /offline no install e limpa caches antigos no activate", async () => {
    const sw = loadServiceWorker();
    sw.cacheStore.set("fisio-offline-v0", new Map());

    const installPromises: Promise<unknown>[] = [];
    sw.listeners.install[0]({
      waitUntil: (p: Promise<unknown>) => installPromises.push(p),
    });
    await Promise.all(installPromises);

    expect(sw.skipWaiting).toHaveBeenCalledTimes(1);
    expect(Array.from(sw.cacheStore.get("fisio-offline-v1")?.keys() ?? [])).toEqual([
      "/offline",
    ]);

    const activatePromises: Promise<unknown>[] = [];
    sw.listeners.activate[0]({
      waitUntil: (p: Promise<unknown>) => activatePromises.push(p),
    });
    await Promise.all(activatePromises);

    expect(sw.claim).toHaveBeenCalledTimes(1);
    expect(sw.cacheStore.has("fisio-offline-v0")).toBe(false);
  });

  it("serve /offline apenas quando uma navegação GET falha por erro de rede, sem cachear respostas", async () => {
    const sw = loadServiceWorker();
    const installPromises: Promise<unknown>[] = [];
    sw.listeners.install[0]({
      waitUntil: (p: Promise<unknown>) => installPromises.push(p),
    });
    await Promise.all(installPromises);

    // Online navigation succeeds via network without caching
    sw.fetchMock.mockResolvedValueOnce(
      new Response("<html>Agenda</html>", { status: 200 }),
    );
    const onlineEvent = createFetchEvent({
      url: "http://localhost:3000/agenda",
    });
    sw.listeners.fetch[0](onlineEvent);
    const onlineResponse = await onlineEvent.getResponsePromise();
    expect(await onlineResponse?.text()).toBe("<html>Agenda</html>");
    expect(Array.from(sw.cacheStore.get("fisio-offline-v1")?.keys() ?? [])).toEqual([
      "/offline",
    ]);

    // Offline navigation falls back to cached /offline
    sw.fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const offlineEvent = createFetchEvent({
      url: "http://localhost:3000/pacientes/123",
    });
    sw.listeners.fetch[0](offlineEvent);
    const offlineResponse = await offlineEvent.getResponsePromise();
    expect(await offlineResponse?.text()).toBe("<html>Offline</html>");
  });

  it("nunca intercepta POST/Server Actions, chamadas /api, /_next, payloads RSC ou requests não-navegação", () => {
    const sw = loadServiceWorker();

    const ignoredCases = [
      { url: "http://localhost:3000/agenda", method: "POST", mode: "navigate" },
      { url: "http://localhost:3000/agenda", method: "GET", mode: "cors" },
      {
        url: "http://localhost:3000/api/financeiro/export",
        method: "GET",
        mode: "navigate",
      },
      {
        url: "http://localhost:3000/_next/static/app.js",
        method: "GET",
        mode: "navigate",
      },
      {
        url: "http://localhost:3000/agenda",
        method: "GET",
        mode: "navigate",
        headers: { RSC: "1" },
      },
      {
        url: "http://localhost:3000/agenda?_rsc=xyz",
        method: "GET",
        mode: "navigate",
      },
    ];

    for (const tc of ignoredCases) {
      const event = createFetchEvent(tc);
      sw.listeners.fetch[0](event);
      expect(event.getResponsePromise()).toBeNull();
    }
  });
});
