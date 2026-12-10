import { headers } from "next/headers";
import { requireSession } from "@/lib/auth/guard";
import { AppShell } from "@/components/shell/app-shell";

export default async function ProtectedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const hdrs = await headers();
  const pathname = hdrs.get("x-fisio-pathname") ?? "/agenda";
  const search = hdrs.get("x-fisio-search") ?? "";
  const session = await requireSession(`${pathname}${search}`);

  return <AppShell userEmail={session.user.email}>{children}</AppShell>;
}
