import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { buildLoginRedirectUrl } from "@/lib/auth/callback-url";

const PUBLIC_PATHS = new Set([
  "/login",
  "/offline",
  "/manifest.webmanifest",
  "/sw.js",
]);

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) return true;
  if (pathname.startsWith("/api/auth/")) return true;
  if (pathname.startsWith("/_next/")) return true;
  if (pathname === "/favicon.ico" || pathname === "/robots.txt") return true;
  return false;
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const sessionResponse = await auth.api.getSession({
    headers: request.headers,
    asResponse: true,
  });

  const payload = sessionResponse.ok
    ? ((await sessionResponse.json().catch(() => null)) as {
        session?: unknown;
        user?: unknown;
      } | null)
    : null;

  if (!payload?.session || !payload?.user) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }
    const loginPath = buildLoginRedirectUrl(pathname, search);
    return NextResponse.redirect(new URL(loginPath, request.url));
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-fisio-pathname", pathname);
  requestHeaders.set("x-fisio-search", search);

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  // Forward sliding-session Set-Cookie headers when Better Auth renews the session
  const setCookie = sessionResponse.headers.get("set-cookie");
  if (setCookie) {
    response.headers.append("set-cookie", setCookie);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
