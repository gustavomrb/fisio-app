export const SW_CACHE_NAME = "fisio-offline-v1";
export const OFFLINE_FALLBACK_PATH = "/offline";
export const PRECACHE_URLS = [OFFLINE_FALLBACK_PATH] as const;

export interface FetchClassificationInput {
  method: string;
  mode: string;
  pathname: string;
  hasRscHeader?: boolean;
  search?: string;
}

/**
 * Online-only Service Worker policy:
 * Only standard GET document navigations are eligible for the static `/offline` fallback.
 * Private API calls, Server Actions (POST), Next.js static/data internals and RSC payloads
 * are never cached or intercepted for offline fallback.
 */
export function shouldServeOfflineFallback(
  input: FetchClassificationInput,
): boolean {
  if (input.method !== "GET") return false;
  if (input.mode !== "navigate") return false;
  if (input.hasRscHeader) return false;
  if (input.search && input.search.includes("_rsc=")) return false;
  if (input.pathname.startsWith("/api/")) return false;
  if (input.pathname.startsWith("/_next/")) return false;
  return true;
}
