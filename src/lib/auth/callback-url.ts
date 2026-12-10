const DEFAULT_AUTH_REDIRECT = "/agenda";

/**
 * Ensures callbackUrl is a safe, same-origin relative path and never points
 * back to /login (avoiding redirect loops) or to an external origin.
 */
export function sanitizeCallbackUrl(
  raw: string | null | undefined,
  fallback = DEFAULT_AUTH_REDIRECT,
): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "http://localhost");
    if (parsed.origin !== "http://localhost") {
      return fallback;
    }
    if (parsed.pathname === "/login" || parsed.pathname.startsWith("/login/")) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

export function buildLoginRedirectUrl(pathname: string, search = ""): string {
  const fullPath = `${pathname}${search}`;
  if (!pathname || pathname === "/" || pathname === "/login") {
    return "/login";
  }
  const safeTarget = sanitizeCallbackUrl(fullPath, "");
  if (!safeTarget) {
    return "/login";
  }
  return `/login?callbackUrl=${encodeURIComponent(safeTarget)}`;
}
