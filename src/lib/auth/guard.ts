import { headers as nextHeaders } from "next/headers";
import { redirect } from "next/navigation";
import { auth, type AuthSession } from "@/lib/auth";
import { buildLoginRedirectUrl } from "@/lib/auth/callback-url";

export type SessionGuardResult =
  | {
      authorized: true;
      session: AuthSession["session"];
      user: AuthSession["user"];
    }
  | {
      authorized: false;
      redirectTo: string;
    };

export async function resolveSessionGuard(options: {
  headers: Headers;
  callbackUrl?: string;
}): Promise<SessionGuardResult> {
  const result = await auth.api.getSession({
    headers: options.headers,
  });

  if (!result) {
    const raw = options.callbackUrl ?? "";
    const queryIndex = raw.indexOf("?");
    const pathname = queryIndex === -1 ? raw : raw.slice(0, queryIndex);
    const search = queryIndex === -1 ? "" : raw.slice(queryIndex);
    const redirectTo = buildLoginRedirectUrl(pathname, search);
    return { authorized: false, redirectTo };
  }

  return {
    authorized: true,
    session: result.session,
    user: result.user,
  };
}

export async function getServerSession(): Promise<AuthSession | null> {
  const hdrs = await nextHeaders();
  return auth.api.getSession({ headers: hdrs });
}

export async function requireSession(callbackUrl?: string): Promise<AuthSession> {
  const hdrs = await nextHeaders();
  const result = await resolveSessionGuard({
    headers: hdrs,
    callbackUrl,
  });

  if (!result.authorized) {
    redirect(result.redirectTo);
  }

  return {
    session: result.session,
    user: result.user,
  };
}
