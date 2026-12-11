import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { getServerSession } from "@/lib/auth/guard";
import { sanitizeCallbackUrl } from "@/lib/auth/callback-url";
import { LoginForm } from "@/components/auth/login-form";
import { OfflineBanner } from "@/components/pwa/offline-banner";

interface LoginPageProps {
  searchParams: Promise<{ callbackUrl?: string | string[] }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const rawCallback = Array.isArray(params.callbackUrl)
    ? params.callbackUrl[0]
    : params.callbackUrl;
  const callbackUrl = sanitizeCallbackUrl(rawCallback);

  const session = await getServerSession();
  if (session) {
    redirect(callbackUrl);
  }

  return (
    <div className="min-h-dvh flex flex-col bg-background">
      <OfflineBanner />
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm space-y-6">
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary text-primary-foreground font-semibold text-sm tracking-tight">
              FA
            </div>
            <div className="space-y-1">
              <h1 className="text-xl font-semibold tracking-tight">
                Fisio App
              </h1>
              <p className="text-xs text-muted-foreground">
                Acesso privado do fisioterapeuta
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-border bg-surface p-6 shadow-xs">
            <LoginForm callbackUrl={callbackUrl} />
          </div>

          <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-muted-foreground">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Ambiente individual protegido por senha.</span>
          </p>
        </div>
      </main>
    </div>
  );
}
