import { headers } from "next/headers";
import { requireSession } from "@/lib/auth/guard";
import { getClinicSettings } from "@/services/settings";
import { AppShell } from "@/components/shell/app-shell";

export default async function ProtectedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const hdrs = await headers();
  const pathname = hdrs.get("x-fisio-pathname") ?? "/agenda";
  const search = hdrs.get("x-fisio-search") ?? "";
  const [session, settings] = await Promise.all([
    requireSession(`${pathname}${search}`),
    getClinicSettings(),
  ]);

  return (
    <AppShell
      userEmail={session.user.email}
      clinicName={settings.clinicName}
      logoDataUrl={settings.logoDataUrl}
      themePreference={settings.themePreference}
    >
      {children}
    </AppShell>
  );
}
